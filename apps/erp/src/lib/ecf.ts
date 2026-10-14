import { getCurrentFormattedDateTime } from "dgii-ecf";

/** "yyyy-mm-dd" → "dd-mm-yyyy" (formato DGII). */
function ddMMyyyy(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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
  issueDate: string;
  dueDate: string | null;
  paymentCondition: string | null;
  currency: string;
  exchangeRate: number | null;
  sequenceExpiresAt: string | null;
  issuer: { rnc: string; name: string; address: string };
  customer: { name: string; rnc: string | null };
  lines: EcfLine[];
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

/**
 * Construye el JSON e-CF v31 desde datos persistidos. Puro y determinístico
 * salvo `signedAt` (FechaHoraFirma), que se puede inyectar en pruebas.
 */
export function buildEcfJson(input: EcfInvoiceInput): EcfBuildResult {
  if (!/^E\d{2}\d{10}$/.test(input.encf)) throw new Error(`e-NCF inválido: ${input.encf}`);
  const rate = input.currency === "USD" ? Number(input.exchangeRate ?? 0) : 1;
  if (rate <= 0) throw new Error("ERROR_TASA_CAMBIO_FALTANTE");
  const toDop = (value: number) => round2(value * rate);

  const gravado18 = input.lines.filter((l) => !l.isExempt && l.itbisRate >= 18);
  const gravado16 = input.lines.filter((l) => !l.isExempt && l.itbisRate >= 16 && l.itbisRate < 18);
  const exentos = input.lines.filter((l) => l.isExempt);
  const sum = (lines: EcfLine[], field: "amount" | "itbis") => lines.reduce((acc, l) => acc + l[field], 0);

  const montoGravado18 = toDop(sum(gravado18, "amount"));
  const montoGravado16 = toDop(sum(gravado16, "amount"));
  const montoExento = toDop(sum(exentos, "amount"));
  const itbis18 = toDop(sum(gravado18, "itbis"));
  const itbis16 = toDop(sum(gravado16, "itbis"));
  const montoGravadoTotal = round2(montoGravado18 + montoGravado16);
  const totalItbis = round2(itbis18 + itbis16);
  const montoTotal = round2(montoGravadoTotal + montoExento + totalItbis);

  const items = input.lines.map((line, index) => ({
    NumeroLinea: String(index + 1),
    IndicadorFacturacion: indicadorFacturacion(line),
    NombreItem: line.description,
    IndicadorBienoServicio: "1",
    CantidadItem: line.qty,
    UnidadMedida: "43",
    PrecioUnitarioItem: toDop(line.unitPrice),
    MontoItem: toDop(line.amount)
  }));

  const tipoPago = input.paymentCondition === "credit" ? "2" : "1";
  const fechaEmision = ddMMyyyy(input.issueDate);
  const fechaFirma = input.signedAt ?? getCurrentFormattedDateTime();

  const json = {
    ECF: {
      Encabezado: {
        Version: "1.0",
        IdDoc: {
          TipoeCF: input.ncfType === "B01" ? "31" : "32",
          eNCF: input.encf,
          ...(input.sequenceExpiresAt ? { FechaVencimientoSecuencia: ddMMyyyy(input.sequenceExpiresAt) } : {}),
          IndicadorMontoGravado: montoExento > 0 ? "1" : "0",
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
        }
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
      FechaHoraFirma: fechaFirma
    }
  };

  return { json, fechaEmision, fechaFirma, montoTotal };
}
