import { getCurrentFormattedDateTime } from "dgii-ecf";

/** "yyyy-mm-dd" → "dd-mm-yyyy" (formato DGII). */
function ddMMyyyy(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function ecfAmountInDop(value: number, currency: string, exchangeRate: number | null): number {
  if (currency === "DOP") return round2(value);
  if (currency !== "USD") throw new Error("Moneda e-CF no soportada");
  const rate = Number(exchangeRate ?? 0);
  if (rate <= 0) throw new Error("ERROR_TASA_CAMBIO_FALTANTE");
  return round2(value * rate);
}

export type EcfLine = {
  description: string;
  qty: number;
  unitPrice: number;
  amount: number;
  itbis: number;
  itbisRate: number;
  isExempt: boolean;
};

export type EcfInvoiceInput = {
  encf: string;
  ncfType: "B01" | "B02";
  ecfType?: "31" | "32" | "33" | "34";
  issueDate: string;
  dueDate: string | null;
  paymentCondition: string | null;
  currency: string;
  exchangeRate: number | null;
  sequenceExpiresAt: string | null;
  issuer: { rnc: string; name: string; address: string };
  customer: { name: string; rnc: string | null };
  lines: EcfLine[];
  reference?: {
    modifiedNcf: string;
    modifiedDate: string;
    modificationCode: "1" | "2" | "3";
    creditNoteIndicator?: "0" | "1";
  };
  signedAt?: string;
};

export type EcfBuildResult = {
  json: Record<string, unknown>;
  fechaEmision: string;
  fechaFirma: string;
  /** Monto total en DOP, para el QR y el código de seguridad. */
  montoTotal: number;
};

function indicadorFacturacion(line: EcfLine): string {
  if (line.isExempt) return "4";
  if (line.itbisRate >= 18) return "1";
  if (line.itbisRate >= 16) return "2";
  if (line.itbisRate > 0) return "3";
  return "4";
}

export type EcfTotalsLine = Pick<EcfLine, "amount" | "itbis" | "itbisRate" | "isExempt">;

/**
 * Totales agrupados como los exige el XML e-CF (gravado 18/16, exento, ITBIS).
 * El redondeo por grupo es la fuente de verdad: QR e impresión deben pasar por aquí
 * para que sus importes coincidan con el XML.
 */
function computeTotals(lines: readonly EcfTotalsLine[], convert: (value: number) => number) {
  const gravado18 = lines.filter((l) => !l.isExempt && l.itbisRate >= 18);
  const gravado16 = lines.filter((l) => !l.isExempt && l.itbisRate >= 16 && l.itbisRate < 18);
  const exentos = lines.filter((l) => l.isExempt);
  const sum = (group: readonly EcfTotalsLine[], field: "amount" | "itbis") => group.reduce((acc, l) => acc + l[field], 0);

  const montoGravado18 = convert(sum(gravado18, "amount"));
  const montoGravado16 = convert(sum(gravado16, "amount"));
  const montoExento = convert(sum(exentos, "amount"));
  const itbis18 = convert(sum(gravado18, "itbis"));
  const itbis16 = convert(sum(gravado16, "itbis"));
  const montoGravadoTotal = round2(montoGravado18 + montoGravado16);
  const totalItbis = round2(itbis18 + itbis16);
  const montoTotal = round2(montoGravadoTotal + montoExento + totalItbis);
  return { montoGravado18, montoGravado16, montoExento, itbis18, itbis16, montoGravadoTotal, totalItbis, montoTotal };
}

/** Total de la factura en DOP con el mismo redondeo por grupo del XML e-CF (QR/impreso coinciden). */
export function ecfInvoiceTotalInDop(lines: readonly EcfTotalsLine[], currency: string, exchangeRate: number | null): number {
  if (currency !== "DOP" && currency !== "USD") throw new Error("Moneda e-CF no soportada");
  const convert = currency === "USD"
    ? (value: number) => ecfAmountInDop(value, "USD", exchangeRate)
    : (value: number) => round2(value);
  return computeTotals(lines, convert).montoTotal;
}

/**
 * Construye el JSON e-CF v31 desde datos persistidos. Puro y determinístico
 * salvo `signedAt` (FechaHoraFirma), que se puede inyectar en pruebas.
 */
export function buildEcfJson(input: EcfInvoiceInput): EcfBuildResult {
  if (!/^E\d{2}\d{10}$/.test(input.encf)) throw new Error(`e-NCF inválido: ${input.encf}`);
  const ecfType = input.ecfType ?? (input.ncfType === "B01" ? "31" : "32");
  if (input.encf.slice(1, 3) !== ecfType) throw new Error("El tipo e-CF no coincide con la secuencia e-NCF");
  if ((ecfType === "33" || ecfType === "34") && !input.reference) {
    throw new Error("Las notas E33/E34 requieren el e-CF modificado");
  }
  if (ecfType === "34" && input.reference?.creditNoteIndicator === undefined) {
    throw new Error("La nota E34 requiere IndicadorNotaCredito según el formato DGII.");
  }
  if (ecfType === "34" && input.reference?.creditNoteIndicator === "1" && input.lines.some((line) => line.itbis > 0)) {
    throw new Error("Una nota de crédito sin derecho a rebajar ITBIS no puede incluir ITBIS.");
  }
  if (input.currency !== "DOP" && input.currency !== "USD") throw new Error("Moneda e-CF no soportada");
  const rate = input.currency === "USD" ? Number(input.exchangeRate ?? 0) : 1;
  if (rate <= 0) throw new Error("ERROR_TASA_CAMBIO_FALTANTE");
  const toDop = (value: number) => ecfAmountInDop(value, input.currency, input.exchangeRate);

  const { montoGravado18, montoGravado16, montoExento, itbis18, itbis16, montoGravadoTotal, totalItbis, montoTotal } = computeTotals(input.lines, toDop);
  const { montoGravado18: montoGravado18Original, montoGravado16: montoGravado16Original, montoExento: montoExentoOriginal, itbis18: itbis18Original, itbis16: itbis16Original, montoGravadoTotal: montoGravadoTotalOriginal, totalItbis: totalItbisOriginal, montoTotal: montoTotalOriginal } = computeTotals(input.lines, round2);

  const items = input.lines.map((line, index) => ({
    NumeroLinea: String(index + 1),
    IndicadorFacturacion: indicadorFacturacion(line),
    NombreItem: line.description,
    IndicadorBienoServicio: "1",
    CantidadItem: line.qty,
    UnidadMedida: "43",
    PrecioUnitarioItem: toDop(line.unitPrice),
    MontoItem: toDop(line.amount),
    ...(input.currency === "USD" ? {
      OtraMonedaDetalle: {
        PrecioOtraMoneda: round2(line.unitPrice),
        MontoItemOtraMoneda: round2(line.amount)
      }
    } : {})
  }));

  const tipoPago = input.paymentCondition === "credit" ? "2" : "1";
  const fechaEmision = ddMMyyyy(input.issueDate);
  const fechaFirma = input.signedAt ?? getCurrentFormattedDateTime();

  const json = {
    ECF: {
      Encabezado: {
        Version: "1.0",
        IdDoc: {
          TipoeCF: ecfType,
          eNCF: input.encf,
          ...(input.sequenceExpiresAt ? { FechaVencimientoSecuencia: ddMMyyyy(input.sequenceExpiresAt) } : {}),
          IndicadorMontoGravado: "0",
          ...(ecfType === "34" && input.reference?.creditNoteIndicator !== undefined
            ? { IndicadorNotaCredito: input.reference.creditNoteIndicator }
            : {}),
          TipoIngresos: "01",
          TipoPago: tipoPago,
          ...(tipoPago === "2" && input.dueDate ? { FechaLimitePago: ddMMyyyy(input.dueDate) } : {}),
          TotalPaginas: 1
        },
        Emisor: {
          RNCEmisor: input.issuer.rnc,
          RazonSocialEmisor: input.issuer.name,
          DireccionEmisor: input.issuer.address,
          FechaEmision: fechaEmision
        },
        Comprador: {
          ...(input.customer.rnc ? { RNCComprador: input.customer.rnc } : {}),
          RazonSocialComprador: input.customer.name
        },
        Totales: {
          MontoGravadoTotal: montoGravadoTotal,
          ...(montoGravado18 > 0 ? { MontoGravadoI1: montoGravado18 } : {}),
          ...(montoGravado16 > 0 ? { MontoGravadoI2: montoGravado16 } : {}),
          MontoExento: montoExento,
          ...(montoGravado18 > 0 ? { ITBIS1: 18, TotalITBIS1: itbis18 } : {}),
          ...(montoGravado16 > 0 ? { ITBIS2: 16, TotalITBIS2: itbis16 } : {}),
          TotalITBIS: totalItbis,
          MontoTotal: montoTotal,
          MontoNoFacturable: 0
        },
        ...(input.currency === "USD" ? {
          OtraMoneda: {
            TipoMoneda: "USD",
            TipoCambio: rate,
            MontoGravadoTotalOtraMoneda: montoGravadoTotalOriginal,
            ...(montoGravado18Original > 0 ? { MontoGravado1OtraMoneda: montoGravado18Original } : {}),
            ...(montoGravado16Original > 0 ? { MontoGravado2OtraMoneda: montoGravado16Original } : {}),
            MontoExentoOtraMoneda: montoExentoOriginal,
            TotalITBISOtraMoneda: totalItbisOriginal,
            ...(montoGravado18Original > 0 ? { TotalITBIS1OtraMoneda: itbis18Original } : {}),
            ...(montoGravado16Original > 0 ? { TotalITBIS2OtraMoneda: itbis16Original } : {}),
            MontoImpuestoAdicionalOtraMoneda: 0,
            MontoTotalOtraMoneda: montoTotalOriginal
          }
        } : {})
      },
      DetallesItems: { Item: items },
      Paginacion: {
        Pagina: {
          PaginaNo: 1,
          NoLineaDesde: 1,
          NoLineaHasta: items.length,
          SubtotalMontoGravadoPagina: montoGravadoTotal,
          ...(montoGravado18 > 0 ? { SubtotalMontoGravado1Pagina: montoGravado18 } : {}),
          ...(montoGravado16 > 0 ? { SubtotalMontoGravado2Pagina: montoGravado16 } : {}),
          SubtotalExentoPagina: montoExento,
          SubtotalItbisPagina: totalItbis,
          ...(itbis18 > 0 ? { SubtotalItbis1Pagina: itbis18 } : {}),
          ...(itbis16 > 0 ? { SubtotalItbis2Pagina: itbis16 } : {}),
          MontoSubtotalPagina: montoTotal,
          SubtotalMontoNoFacturablePagina: 0
        }
      },
      ...(input.reference ? {
        InformacionReferencia: {
          NCFModificado: input.reference.modifiedNcf,
          FechaNCFModificado: ddMMyyyy(input.reference.modifiedDate),
          CodigoModificacion: input.reference.modificationCode
        }
      } : {}),
      FechaHoraFirma: fechaFirma
    }
  };

  return { json, fechaEmision, fechaFirma, montoTotal };
}
