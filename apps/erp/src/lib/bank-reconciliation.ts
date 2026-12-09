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

function parseIsoDateStrict(raw: string, lineNo: number): string {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error(`Línea ${lineNo}: fecha inválida "${trimmed}" (se espera YYYY-MM-DD).`);
  }
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
    throw new Error(`Línea ${lineNo}: fecha inexistente "${trimmed}".`);
  }
  return trimmed;
}

function parseCentsStrict(raw: string, label: string, lineNo: number, allowNegative = false): number {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return 0;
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

    const postedOn = parseIsoDateStrict(cols[dateIdx] ?? "", lineNo);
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

type StatementLineContent = {
  postedOn: string;
  description: string;
  reference: string | null;
  debitCents: number;
  creditCents: number;
  currency: string;
};

/** Clave del contenido de una línea, sin su posición en el archivo: el mismo movimiento en otro extracto da la misma clave. */
export function statementLineContentKey(line: StatementLineContent): string {
  return JSON.stringify([line.postedOn, line.description.trim(), (line.reference ?? "").trim(), line.debitCents, line.creditCents, line.currency]);
}

/**
 * Separa las líneas del archivo que todavía no existen en la cuenta. Cuenta repeticiones: si el extracto trae dos cargos
 * idénticos y la cuenta ya tiene uno, solo el segundo es nuevo.
 */
export function splitNewStatementLines<T extends StatementLineContent>(
  lines: T[],
  existing: StatementLineContent[]
): { fresh: T[]; skipped: number } {
  const remaining = new Map<string, number>();
  for (const line of existing) {
    const key = statementLineContentKey(line);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const fresh: T[] = [];
  let skipped = 0;
  for (const line of lines) {
    const key = statementLineContentKey(line);
    const left = remaining.get(key) ?? 0;
    if (left > 0) {
      remaining.set(key, left - 1);
      skipped += 1;
    } else {
      fresh.push(line);
    }
  }
  return { fresh, skipped };
}

function daysBetween(isoA: string, isoB: string): number {
  const a = new Date(`${isoA}T00:00:00.000Z`).getTime();
  const b = new Date(`${isoB}T00:00:00.000Z`).getTime();
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export function suggestBankMatches(input: {
  dealerId: string;
  bankAccountId: string;
  lines: Array<{
    id: string;
    postedOn: string;
    debitCents: number;
    creditCents: number;
    currency: SupportedCurrency;
    status: string;
  }>;
  transactions: BankTransactionCandidate[];
  dayTolerance?: number;
}): BankMatchSuggestion[] {
  const tolerance = input.dayTolerance ?? 3;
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

    const candidates = scopedTransactions.filter(
      (tx) =>
        tx.type === expectedType
        && tx.currency === line.currency
        && tx.amountCents === expectedAmount
        && daysBetween(tx.date, line.postedOn) <= tolerance
    );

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
  commission_accrued: "Comisiones",
  commission_paid: "Pago de comisiones",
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
