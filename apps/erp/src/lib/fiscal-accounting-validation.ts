import { validateDocument, type DocumentKind } from "./document-validation";

export type FiscalValidationReport = {
  es_valida: boolean;
  puntuacion_completitud: `${number}%`;
  errores: string[];
  advertencias: string[];
  desglose_validacion: {
    emisor: "CORRECTO" | "INCOMPLETO";
    ncf_coherencia: "CORRECTO" | "INCONSISTENTE";
    datos_cliente: "CORRECTO" | "INCOMPLETO";
    metodos_pago: "CORRECTO" | "INCOMPLETO";
    requisitos_ecf: "CORRECTO" | "INCOMPLETO" | "NO_APLICA";
  };
};

export type FiscalInvoiceInput = {
  emisor: { document_type?: string | null; document?: string | null; legal_name?: string | null; name?: string | null; address?: string | null; phone?: string | null; email?: string | null };
  comprobante: { type?: string | null; title?: string | null; ncf?: string | null };
  cliente: { name?: string | null; document_type?: string | null; document?: string | null; address?: string | null; phone?: string | null };
  fecha_emision?: string | null;
  fecha_vencimiento?: string | null;
  condicion_pago?: string | null;
  metodo_pago?: string | { type?: string | null; bank_origin_destination?: string | null } | null;
  monto_inicial?: number | null;
  monto_financiar?: number | null;
  entidad_financiera?: string | null;
  banco_origen_destino?: string | null;
  moneda?: string | null;
  exchange_rate?: number | null;
  total?: number | null;
  lineas?: Array<{ qty?: number | null; unit_price?: number | null; amount?: number | null; itbis?: number | null; itbis_rate?: number | null; is_exempt?: boolean | null; description?: string | null }>;
  ecf?: { security_code?: string | null; signed_at?: string | null; qr?: string | null } | null;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function number(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : Number(value ?? 0);
}

function has(value: unknown): boolean {
  return text(value).length > 0;
}

function parseInput(input: FiscalInvoiceInput | string): FiscalInvoiceInput {
  if (typeof input !== "string") return input;
  try {
    return JSON.parse(input) as FiscalInvoiceInput;
  } catch {
    const result: Record<string, string> = {};
    for (const line of input.split(/\r?\n/)) {
      const match = line.match(/^\s*([^:=]+)\s*[:=]\s*(.*?)\s*$/);
      if (match) result[match[1]!.trim()] = match[2]!.trim();
    }
    return {
      emisor: { legal_name: result.legal_name ?? result["Razón Social"], document: result.rnc ?? result.cedula ?? result["RNC/Cédula"], address: result.address ?? result["Dirección"], phone: result.phone ?? result["Teléfono"], email: result.email ?? result["Correo"] },
      comprobante: { type: result.ncf_type ?? result["Tipo de Documento"], ncf: result.ncf ?? result.NCF },
      cliente: { name: result.customer_name ?? result["Cliente"], document: result.customer_document ?? result["RNC/Cédula Cliente"] },
      condicion_pago: result.condicion_pago ?? result["Condición de pago"],
      metodo_pago: result.metodo_pago ?? result["Método de pago"],
      moneda: result.moneda ?? result.currency,
      total: Number(result.total ?? result.Total ?? 0)
    };
  }
}

function isElectronic(input: FiscalInvoiceInput, ncf: string): boolean {
  return ncf.startsWith("E") || /electr[oó]nica|e-cf/i.test(`${input.comprobante.type ?? ""} ${input.comprobante.title ?? ""}`);
}

export function validateFiscalInvoice(inputValue: FiscalInvoiceInput | string): FiscalValidationReport {
  const input = parseInput(inputValue);
  const errors: string[] = [];
  const warnings: string[] = [];
  const ncf = text(input.comprobante?.ncf).toUpperCase();
  const electronic = isElectronic(input, ncf);
  const declaredType = text(input.comprobante?.type).toUpperCase();
  const issuerDocument = text(input.emisor?.document);
  const issuerType = text(input.emisor?.document_type) as DocumentKind;
  const customerDocument = text(input.cliente?.document);
  const customerType = text(input.cliente?.document_type) as DocumentKind;
  const paymentCondition = text(input.condicion_pago).toLowerCase();
  const methodValue = typeof input.metodo_pago === "string" ? input.metodo_pago : text(input.metodo_pago?.type);
  const method = methodValue.toLowerCase();
  const bank = text(typeof input.metodo_pago === "object" ? input.metodo_pago?.bank_origin_destination : input.banco_origen_destino);
  const total = number(input.total);
  const currency = text(input.moneda).toUpperCase();
  const exchangeRate = number(input.exchange_rate);

  const issuerComplete = [input.emisor?.legal_name, issuerDocument, input.emisor?.address, input.emisor?.phone, input.emisor?.email].every(has);
  if (!issuerComplete || !["rnc", "cedula"].includes(issuerType) || !validateDocument(issuerDocument, issuerType).verified) errors.push("ERROR_EMISOR_INCOMPLETO");

  if (electronic) {
    if (!/^E\d{2}\d{10}$/.test(ncf)) errors.push("ERROR_NCF_INCONSISTENTE");
    if (!input.ecf?.security_code || !input.ecf.signed_at || !input.ecf.qr) errors.push("ERROR_FIRMA_DIGITAL_FALTANTE");
  } else if (!/^B\d{2}\d{8}$/.test(ncf) || ncf.startsWith("E") || declaredType.includes("ELECTR")) {
    errors.push("ERROR_NCF_INCONSISTENTE");
  }

  const customerRequired = declaredType.includes("B01") || paymentCondition.includes("crédito") || paymentCondition.includes("credito") || number(input.monto_financiar) > 0;
  const customerComplete = has(input.cliente?.name) && (!customerRequired || (has(customerDocument) && ["rnc", "cedula"].includes(customerType) && validateDocument(customerDocument, customerType).verified));
  if (!customerComplete) errors.push("ERROR_CLIENTE_INCOMPLETO");

  const financing = method.includes("financ") || number(input.monto_financiar) > 0 || paymentCondition.includes("crédito") || paymentCondition.includes("credito");
  const cashOnly = method.includes("efectivo") && !method.includes("transfer") && !method.includes("cheque") && !financing;
  const paymentComplete = has(input.condicion_pago) && has(methodValue)
    && (!financing || (number(input.monto_financiar) > 0 && has(input.entidad_financiera)))
    && (!(method.includes("transfer") || method.includes("cheque")) || has(bank));
  if (!paymentComplete) errors.push("ERROR_METODO_PAGO_INCOMPLETO");

  if (currency === "USD" && exchangeRate <= 0) errors.push("ERROR_TASA_CAMBIO_FALTANTE");
  const totalDop = currency === "USD" ? total * exchangeRate : total;
  if (totalDop > 1_000_000 && cashOnly) warnings.push("ALERTA_CUMPLIMIENTO_EFECTIVO_EXCEDIDO");

  let linesComplete = Array.isArray(input.lineas) && input.lineas.length > 0;
  for (const line of input.lineas ?? []) {
    const qty = number(line.qty);
    const unitPrice = number(line.unit_price);
    const amount = number(line.amount);
    const itbis = number(line.itbis);
    const rate = number(line.itbis_rate);
    if (!has(line.description) || qty <= 0 || unitPrice < 0 || amount < 0 || itbis < 0 || Math.abs(amount - qty * unitPrice) > 0.01) linesComplete = false;
    if (line.is_exempt && (itbis !== 0 || rate !== 0)) linesComplete = false;
    if (!line.is_exempt && itbis > 0 && rate <= 0) linesComplete = false;
  }
  if (!linesComplete) errors.push("ERROR_DETALLE_IMPOSITIVO_INCOMPLETO");

  const sections = [issuerComplete, /^([BE])\d{2}\d{8,10}$/.test(ncf) && (electronic ? Boolean(input.ecf?.security_code && input.ecf.signed_at && input.ecf.qr) : !declaredType.includes("ELECTR")), customerComplete, paymentComplete, electronic ? Boolean(input.ecf?.security_code && input.ecf.signed_at && input.ecf.qr) : true, linesComplete];
  const score = Math.round((sections.filter(Boolean).length / sections.length) * 100);
  const hasCriticalErrors = errors.some((error) => !error.startsWith("ALERTA_"));

  return {
    es_valida: !hasCriticalErrors,
    puntuacion_completitud: `${score}%`,
    errores: errors,
    advertencias: warnings,
    desglose_validacion: {
      emisor: issuerComplete && errors.indexOf("ERROR_EMISOR_INCOMPLETO") === -1 ? "CORRECTO" : "INCOMPLETO",
      ncf_coherencia: errors.includes("ERROR_NCF_INCONSISTENTE") ? "INCONSISTENTE" : "CORRECTO",
      datos_cliente: customerComplete ? "CORRECTO" : "INCOMPLETO",
      metodos_pago: paymentComplete ? "CORRECTO" : "INCOMPLETO",
      requisitos_ecf: electronic ? (errors.includes("ERROR_FIRMA_DIGITAL_FALTANTE") ? "INCOMPLETO" : "CORRECTO") : "NO_APLICA"
    }
  };
}
