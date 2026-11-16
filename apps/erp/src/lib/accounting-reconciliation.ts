/**
 * Conciliación contable pura, sin DB ni UI. Trabaja en centavos con BigInt y
 * reporta diferencias; no las ajusta ni aplica tolerancias.
 * No convierte monedas: todas las entradas deben estar en la misma moneda.
 */
import {
  postingKey,
  type AccountRole,
  type PostingRole
} from "@/lib/accounting-posting";

export interface TrialBalanceLine {
  accountId: string;
  debit: string;
  credit: string;
}

export interface TrialBalanceRow {
  accountId: string;
  debitCents: bigint;
  creditCents: bigint;
  /** Débitos menos créditos; negativo significa saldo acreedor. */
  balanceCents: bigint;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  totalDebitCents: bigint;
  totalCreditCents: bigint;
  balanced: boolean;
}

export interface ReconciliationSource {
  dealerId: string;
  sourceType: string;
  sourceId: string;
  postingRole: PostingRole;
}

export interface InvoiceTotalInput {
  dealerId: string;
  sourceType: string;
  sourceId: string;
  total: string;
}

export interface PostedInvoiceLine {
  dealerId: string;
  sourceType: string;
  sourceId: string;
  role: AccountRole;
  debit: string;
  credit: string;
}

export const ACCOUNTING_CONTROL_ROLES = [
  "accounts_receivable",
  "accounts_payable",
  "cash",
  "bank",
  "inventory"
] as const;

export type AccountingControlRole = (typeof ACCOUNTING_CONTROL_ROLES)[number];

export interface AuxiliaryControlBalanceInput {
  dealerId: string;
  mappings: Array<{ dealerId: string; role: AccountingControlRole; accountId: string }>;
  auxiliary: Array<{ dealerId: string; role: AccountingControlRole; baseAmount: string }>;
  control: Array<{ dealerId: string; accountId: string; debit: string; credit: string }>;
}

export interface AuxiliaryControlBalanceRow {
  role: AccountingControlRole;
  auxiliaryCents: bigint;
  controlCents: bigint;
  differenceCents: bigint;
  hasSnapshot: boolean;
  hasMapping: boolean;
  balanced: boolean;
}

export interface InvoiceReconciliationRow {
  dealerId: string;
  sourceType: string;
  sourceId: string;
  invoiceTotalCents: bigint;
  /** Neto + ITBIS contabilizado: créditos menos débitos de sales_revenue y tax_payable. */
  postedCents: bigint;
  /** Factura menos contabilidad; positivo significa que falta contabilizar. */
  differenceCents: bigint;
}

const AMOUNT_PATTERN = /^(\d+)(?:\.(\d+))?$/;

const INVOICE_ROLES = new Set<AccountRole>(["sales_revenue", "tax_payable"]);

/** Normaliza a centavos (mitad hacia arriba), igual que accounting-posting. */
function toCents(value: string, label: string): bigint {
  if (typeof value !== "string") throw new Error(`Importe inválido en ${label}`);

  const match = AMOUNT_PATTERN.exec(value);
  if (!match) throw new Error(`Importe inválido en ${label}: ${String(value)}`);

  const fraction = match[2] ?? "";
  let cents = BigInt(match[1]!) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  if (fraction.length > 2 && fraction.charAt(2) >= "5") cents++;
  return cents;
}

function sumAmounts(values: readonly string[], label: string): bigint {
  let total = 0n;
  for (const value of values) total += toCents(value, label);
  return total;
}

function reconciliationKey(source: ReconciliationSource): string {
  return postingKey({
    dealerId: source.dealerId,
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    role: source.postingRole
  });
}

function sourceIdentity(source: {
  dealerId: string;
  sourceType: string;
  sourceId: string;
}): string {
  return JSON.stringify([source.dealerId, source.sourceType, source.sourceId]);
}

export function trialBalance(lines: readonly TrialBalanceLine[]): TrialBalance {
  const rows = new Map<string, TrialBalanceRow>();
  let totalDebitCents = 0n;
  let totalCreditCents = 0n;

  for (const line of lines) {
    const debitCents = toCents(line.debit, `${line.accountId}.debit`);
    const creditCents = toCents(line.credit, `${line.accountId}.credit`);
    const row = rows.get(line.accountId) ?? {
      accountId: line.accountId,
      debitCents: 0n,
      creditCents: 0n,
      balanceCents: 0n
    };

    row.debitCents += debitCents;
    row.creditCents += creditCents;
    row.balanceCents = row.debitCents - row.creditCents;
    rows.set(line.accountId, row);

    totalDebitCents += debitCents;
    totalCreditCents += creditCents;
  }

  return {
    rows: [...rows.values()],
    totalDebitCents,
    totalCreditCents,
    balanced: totalDebitCents === totalCreditCents
  };
}

export function isBalanced(
  debits: readonly string[],
  credits: readonly string[]
): boolean {
  return sumAmounts(debits, "débitos") === sumAmounts(credits, "créditos");
}

export function detectDuplicateSources(
  entries: readonly ReconciliationSource[]
): string[] {
  const counts = new Map<string, number>();

  for (const entry of entries) {
    const key = reconciliationKey(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
    .sort();
}

export function missingRequiredEvents(
  expected: readonly ReconciliationSource[],
  existing: readonly ReconciliationSource[]
): ReconciliationSource[] {
  const existingKeys = new Set(existing.map(reconciliationKey));
  return expected.filter((event) => !existingKeys.has(reconciliationKey(event)));
}

export function reconcileInvoiceTotals(
  invoices: readonly InvoiceTotalInput[],
  postedLines: readonly PostedInvoiceLine[]
): InvoiceReconciliationRow[] {
  const postedBySource = new Map<string, bigint>();

  for (const line of postedLines) {
    if (!INVOICE_ROLES.has(line.role)) continue;

    const debitCents = toCents(line.debit, `${line.sourceId}.${line.role}.debit`);
    const creditCents = toCents(line.credit, `${line.sourceId}.${line.role}.credit`);
    const key = sourceIdentity(line);

    postedBySource.set(key, (postedBySource.get(key) ?? 0n) + creditCents - debitCents);
  }

  return invoices.map((invoice) => {
    const invoiceTotalCents = toCents(invoice.total, `${invoice.sourceId}.total`);
    const postedCents = postedBySource.get(sourceIdentity(invoice)) ?? 0n;

    return {
      dealerId: invoice.dealerId,
      sourceType: invoice.sourceType,
      sourceId: invoice.sourceId,
      invoiceTotalCents,
      postedCents,
      differenceCents: invoiceTotalCents - postedCents
    };
  });
}

export function reconcileAuxiliaryControls(input: AuxiliaryControlBalanceInput): AuxiliaryControlBalanceRow[] {
  return ACCOUNTING_CONTROL_ROLES.map((role) => {
    const auxiliaryLines = input.auxiliary.filter((line) => line.dealerId === input.dealerId && line.role === role);
    const accountIds = new Set(
      input.mappings
        .filter((mapping) => mapping.dealerId === input.dealerId && mapping.role === role)
        .map((mapping) => mapping.accountId)
    );
    let auxiliaryCents = 0n;
    let controlCents = 0n;
    for (const line of auxiliaryLines) auxiliaryCents += toCents(line.baseAmount, `${role}.auxiliary`);
    for (const line of input.control) {
      if (line.dealerId !== input.dealerId || !accountIds.has(line.accountId)) continue;
      controlCents += toCents(line.debit, `${role}.debit`) - toCents(line.credit, `${role}.credit`);
    }
    if (role === "accounts_payable") controlCents = -controlCents;
    const differenceCents = controlCents - auxiliaryCents;
    const hasSnapshot = auxiliaryLines.length > 0;
    const hasMapping = accountIds.size > 0;
    return {
      role,
      auxiliaryCents,
      controlCents,
      differenceCents,
      hasSnapshot,
      hasMapping,
      balanced: hasSnapshot && hasMapping && differenceCents === 0n
    };
  });
}
