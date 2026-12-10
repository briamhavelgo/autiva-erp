import { createHash } from "node:crypto";

export const MAX_BANK_STATEMENT_BYTES = 5 * 1024 * 1024;
export type SupportedCurrency = "DOP" | "USD";

export interface ParsedBankStatementLine {
  lineNo: number;
  postedOn: string;
  description: string;
  reference: string | null;
  debitCents: number;
  creditCents: number;
  balanceCents: number | null;
  currency: SupportedCurrency;
  lineFingerprint: string;
}

export interface ParsedBankStatementResult {
  delimiter: "," | ";";
  fileSha256: string;
  lines: ParsedBankStatementLine[];
  totalDebitCents: number;
  totalCreditCents: number;
}

export interface BankTransactionCandidate {
  id: string;
  dealerId: string;
  bankAccountId: string | null;
  type: "income" | "expense";
  amountCents: number;
  currency: SupportedCurrency;
  date: string;
  note: string | null;
  counterparty: string | null;
  recordStatus?: string;
  reconciled?: boolean;
}

export type StatementDateFormat = "auto" | "dmy" | "mdy";

export interface BankMatchCriteria {
  dayTolerance?: number;
  amountToleranceCents?: number;
  matchByDate?: boolean;
  matchByReference?: boolean;
  matchByAmount?: boolean;
}

export interface BankMatchSuggestion {
  lineId: string;
  status: "unique" | "ambiguous" | "none";
  candidates: BankTransactionCandidate[];
}

export interface CashFlowMovement {
  sourceType: string | null;
  debitCents: number;
  creditCents: number;
}

export interface CashFlowCategoryRow {
  category: string;
  inflows: number;
  outflows: number;
  net: number;
}

export interface CashFlowStatement {
  rows: CashFlowCategoryRow[];
  totalInflows: number;
  totalOutflows: number;
  netCashFlow: number;
}

const HEADER_ALIASES: Record<string, string> = {
  date: "date",
  fecha: "date",
  posted_on: "date",
  description: "description",
  descripcion: "description",
  concepto: "description",
  reference: "reference",
  referencia: "reference",
  ref: "reference",
  debit: "debit",
  debito: "debit",
  retiro: "debit",
  credit: "credit",
  credito: "credit",
  deposito: "credit",
  balance: "balance",
  saldo: "balance",
  currency: "currency",
  moneda: "currency"
};

function parseCsvRow(line: string, delimiter: "," | ";"): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (inQuotes) throw new Error("Comillas sin cerrar en el archivo CSV.");
  cells.push(current.trim());
  return cells;
}

function validateYmd(year: number, month: number, day: number, raw: string, lineNo: number): string {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Línea ${lineNo}: fecha inválida "${raw}".`);
  }
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error(`Línea ${lineNo}: fecha inexistente "${raw}".`);
  }
  return iso;
}

export function parseBankStatementDate(raw: string, lineNo: number, format: StatementDateFormat = "auto"): string {
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return validateYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]), trimmed, lineNo);
  }
  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(trimmed);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (slashMatch[3]!.length === 2) y += y >= 70 ? 1900 : 2000;
    let day = a;
    let month = b;
    if (format === "mdy" || (format === "auto" && b > 12 && a <= 12)) {
      month = a;
      day = b;
    }
    return validateYmd(y, month, day, trimmed, lineNo);
  }
  throw new Error(`Línea ${lineNo}: fecha inválida "${trimmed}" (usa YYYY-MM-DD, DD/MM/YYYY o MM/DD/YYYY).`);
}

function parseCentsStrict(raw: string, label: string, lineNo: number, allowNegative = false): number {
  let cleaned = raw.trim().replace(/^(?:RD\$|US\$|\$|DOP|USD)\s*/i, "").replace(/\s+/g, "");
  if (!cleaned) return 0;
  // Formato europeo/latino 1.234,56 -> 1234.56
  if (/^-?\d{1,3}(?:\.\d{3})*,\d{1,2}$/.test(cleaned) || /^-?\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    cleaned = cleaned.replace(/,/g, "");
  }
  const pattern = allowNegative ? /^-?\d+(?:\.\d{1,2})?$/ : /^\d+(?:\.\d{1,2})?$/;
  if (!pattern.test(cleaned)) {
    throw new Error(`Línea ${lineNo}: monto inválido en ${label} ("${raw}").`);
  }
  const negative = cleaned.startsWith("-");
  const abs = negative ? cleaned.slice(1) : cleaned;
  const [whole = "0", frac = ""] = abs.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error(`Línea ${lineNo}: monto fuera de rango en ${label}.`);
  return negative ? -cents : cents;
}

export function parseBankStatementCsv(input: {
  content: string;
  expectedCurrency: SupportedCurrency;
  byteLength?: number;
  dateFormat?: StatementDateFormat;
}): ParsedBankStatementResult {
  const byteLength = input.byteLength ?? Buffer.byteLength(input.content, "utf8");
  if (byteLength === 0) throw new Error("El extracto está vacío.");
  if (byteLength > MAX_BANK_STATEMENT_BYTES) {
    throw new Error("El extracto supera el tamaño máximo permitido de 5 MB.");
  }
  if (input.content.includes("\u0000")) {
    throw new Error("Contenido binario inválido; solo se admite CSV UTF-8.");
  }

  const rawLines = input.content.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    throw new Error("El extracto debe incluir encabezados y al menos una línea de movimiento.");
  }

  const headerLine = rawLines[0]!;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const delimiter: "," | ";" = semiCount > commaCount ? ";" : ",";

  const rawHeaders = parseCsvRow(headerLine, delimiter);
  const mappedHeaders = rawHeaders.map((h) => HEADER_ALIASES[h.toLowerCase().trim()] ?? "");
  const indexOf = (name: string) => mappedHeaders.indexOf(name);

  const dateIdx = indexOf("date");
  const descIdx = indexOf("description");
  const debitIdx = indexOf("debit");
  const creditIdx = indexOf("credit");
  if (dateIdx < 0 || descIdx < 0 || debitIdx < 0 || creditIdx < 0) {
    throw new Error("Encabezados requeridos faltantes: date/fecha, description/descripcion, debit/debito, credit/credito.");
  }
  const refIdx = indexOf("reference");
  const balanceIdx = indexOf("balance");
  const currencyIdx = indexOf("currency");

  const lines: ParsedBankStatementLine[] = [];
  let totalDebitCents = 0;
  let totalCreditCents = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const lineNo = i;
    const cols = parseCsvRow(rawLines[i]!, delimiter);
    if (cols.length !== rawHeaders.length) {
      throw new Error(`Línea ${lineNo}: cantidad de columnas (${cols.length}) no coincide con el encabezado (${rawHeaders.length}).`);
    }

    const postedOn = parseBankStatementDate(cols[dateIdx] ?? "", lineNo, input.dateFormat ?? "auto");
    const description = (cols[descIdx] ?? "").trim();
    if (!description) throw new Error(`Línea ${lineNo}: descripción requerida.`);

    const reference = refIdx >= 0 ? (cols[refIdx] ?? "").trim() || null : null;
    const debitCents = parseCentsStrict(cols[debitIdx] ?? "", "debit", lineNo);
    const creditCents = parseCentsStrict(cols[creditIdx] ?? "", "credit", lineNo);
    if ((debitCents > 0 && creditCents > 0) || (debitCents === 0 && creditCents === 0)) {
      throw new Error(`Línea ${lineNo}: debe tener exactamente un monto > 0 en débito o en crédito.`);
    }

    const balanceRaw = balanceIdx >= 0 ? (cols[balanceIdx] ?? "").trim() : "";
    const balanceCents = balanceRaw ? parseCentsStrict(balanceRaw, "balance", lineNo, true) : null;

    const lineCurrencyRaw = currencyIdx >= 0 ? (cols[currencyIdx] ?? "").trim().toUpperCase() : input.expectedCurrency;
    if (lineCurrencyRaw !== input.expectedCurrency) {
      throw new Error(`Línea ${lineNo}: moneda "${lineCurrencyRaw}" no coincide con la cuenta (${input.expectedCurrency}).`);
    }

    const lineFingerprint = createHash("sha256")
      .update(`${lineNo}|${postedOn}|${description}|${reference ?? ""}|${debitCents}|${creditCents}|${input.expectedCurrency}`)
      .digest("hex");

    totalDebitCents += debitCents;
    totalCreditCents += creditCents;
    lines.push({
      lineNo,
      postedOn,
      description,
      reference,
      debitCents,
      creditCents,
      balanceCents,
      currency: input.expectedCurrency,
      lineFingerprint
    });
  }

  const fileSha256 = createHash("sha256").update(input.content, "utf8").digest("hex");
  return { delimiter, fileSha256, lines, totalDebitCents, totalCreditCents };
}

function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(`${isoA}T00:00:00.000Z`).getTime();
  const b = new Date(`${isoB}T00:00:00.000Z`).getTime();
  return Math.abs(Math.round((a - b) / 86_400_000));
}

function normalizeRefToken(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function referencesMatch(lineRef: string | null | undefined, lineDesc: string | null | undefined, tx: BankTransactionCandidate): boolean {
  const ref = normalizeRefToken(lineRef);
  const haystack = `${normalizeRefToken(tx.note)} ${normalizeRefToken(tx.counterparty)}`;
  if (ref.length >= 3 && haystack.includes(ref)) return true;
  const desc = normalizeRefToken(lineDesc);
  const txNote = normalizeRefToken(tx.note);
  return desc.length >= 4 && txNote.length >= 4 && (desc.includes(txNote) || txNote.includes(desc));
}

export function suggestBankMatches(input: {
  dealerId: string;
  bankAccountId: string;
  lines: Array<{
    id: string;
    postedOn: string;
    description?: string | null;
    reference?: string | null;
    debitCents: number;
    creditCents: number;
    currency: SupportedCurrency;
    status: string;
  }>;
  transactions: BankTransactionCandidate[];
  dayTolerance?: number;
  criteria?: BankMatchCriteria;
}): BankMatchSuggestion[] {
  const matchByDate = input.criteria?.matchByDate ?? true;
  const matchByAmount = input.criteria?.matchByAmount ?? true;
  const matchByReference = input.criteria?.matchByReference ?? false;
  const tolerance = input.criteria?.dayTolerance ?? input.dayTolerance ?? 3;
  const amountTol = input.criteria?.amountToleranceCents ?? 0;

  const scopedTransactions = input.transactions.filter(
    (tx) =>
      tx.dealerId === input.dealerId
      && tx.bankAccountId === input.bankAccountId
      && tx.recordStatus !== "voided"
      && tx.reconciled !== true
  );

  return input.lines.map((line) => {
    if (line.status !== "unmatched") {
      return { lineId: line.id, status: "none", candidates: [] };
    }
    const expectedType = line.creditCents > 0 ? "income" : "expense";
    const expectedAmount = line.creditCents > 0 ? line.creditCents : line.debitCents;

    const candidates = scopedTransactions.filter((tx) => {
      if (tx.type !== expectedType || tx.currency !== line.currency) return false;
      if (matchByAmount && Math.abs(tx.amountCents - expectedAmount) > amountTol) return false;
      if (matchByDate && daysBetween(tx.date, line.postedOn) > tolerance) return false;
      if (matchByReference && !referencesMatch(line.reference, line.description, tx)) return false;
      return true;
    });

    if (candidates.length === 1) return { lineId: line.id, status: "unique", candidates };
    if (candidates.length > 1) return { lineId: line.id, status: "ambiguous", candidates };
    return { lineId: line.id, status: "none", candidates: [] };
  });
}

const CASH_FLOW_LABELS: Record<string, string> = {
  invoice_revenue: "Cobros y ventas",
  payment_collection: "Cobros de clientes",
  invoice_cost: "Costos operativos",
  supplier_tax_document: "Pagos a proveedores e impuestos",
  supplier_tax_payment: "Pagos de impuestos / proveedores",
  supplier_advance: "Anticipos a proveedores",
  "supplier_advance:reversal": "Anticipos a proveedores",
  consignment_settlement_payment: "Pago a propietario de consignación",
  commission_accrued: "Comisiones",
  commission_paid: "Pago de comisiones",
  vehicle_cost_component: "Costos de vehículos",
  vehicle_cost_cogs_adjustment: "Ajustes de costo de venta",
  trade_in_received: "Permutas recibidas",
  transaction_transfer: "Movimientos directos de caja y bancos",
  opening_balance: "Saldos de apertura"
};

export function buildCashFlowStatement(movements: CashFlowMovement[]): CashFlowStatement {
  const grouped = new Map<string, { inflows: number; outflows: number }>();
  for (const item of movements) {
    const label = CASH_FLOW_LABELS[item.sourceType ?? ""] ?? (item.sourceType || "Otros movimientos de efectivo");
    const entry = grouped.get(label) ?? { inflows: 0, outflows: 0 };
    entry.inflows += item.debitCents;
    entry.outflows += item.creditCents;
    grouped.set(label, entry);
  }

  let totalInflowsCents = 0;
  let totalOutflowsCents = 0;
  const rows: CashFlowCategoryRow[] = [];
  for (const [category, totals] of grouped) {
    if (totals.inflows === 0 && totals.outflows === 0) continue;
    totalInflowsCents += totals.inflows;
    totalOutflowsCents += totals.outflows;
    rows.push({
      category,
      inflows: totals.inflows / 100,
      outflows: totals.outflows / 100,
      net: (totals.inflows - totals.outflows) / 100
    });
  }
  rows.sort((a, b) => a.category.localeCompare(b.category));
  return {
    rows,
    totalInflows: totalInflowsCents / 100,
    totalOutflows: totalOutflowsCents / 100,
    netCashFlow: (totalInflowsCents - totalOutflowsCents) / 100
  };
}
