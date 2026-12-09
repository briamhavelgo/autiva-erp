import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyBankReconciliation } from "@/lib/bank-reconciliation-classification";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import {
  bankDocumentStatus,
  type BankDocumentKind,
  type BankDocumentStatus
} from "@/lib/bank-documents";

export const BANK_DOCUMENTS_MAX_ROWS = 5000;
const BANK_DOCUMENTS_STATUS_SCAN_MAX_ROWS = 20_000;
const BANK_DOCUMENTS_RECONCILIATION_LINES_MAX_ROWS = 5000;
export const BANK_DOCUMENTS_LIMIT_MESSAGE =
  "No se pudo completar la lectura de documentos. Acota por fecha, cuenta u otros filtros e inténtalo de nuevo.";

export class BankDocumentsLimitError extends Error {
  readonly code = "BANK_DOCUMENTS_LIMIT_EXCEEDED";

  constructor() {
    super(BANK_DOCUMENTS_LIMIT_MESSAGE);
    this.name = "BankDocumentsLimitError";
  }
}

export function isBankDocumentsLimitError(error: unknown): error is BankDocumentsLimitError {
  return typeof error === "object" && error !== null && "code" in error &&
    error.code === "BANK_DOCUMENTS_LIMIT_EXCEEDED";
}

export interface BankDocumentRow {
  id: string;
  date: string;
  kind: BankDocumentKind;
  bankAccountId: string;
  bankAccountName: string;
  number: string | null;
  reference: string | null;
  beneficiary: string | null;
  beneficiaryBank: string | null;
  beneficiaryAccount: string | null;
  conceptId: string | null;
  conceptName: string | null;
  amount: number;
  currency: string;
  note: string | null;
  voidReason: string | null;
  deliveredAt: string | null;
  /** manual = registrado aquí o en Finanzas; automatic = viene de un pago a proveedor (se anula desde el pago). */
  originType: string;
  status: BankDocumentStatus;
}

export interface BankDocumentFilters {
  bankAccountId?: string | null;
  kind?: BankDocumentKind | null;
  status?: BankDocumentStatus | null;
  from?: string | null;
  to?: string | null;
}

export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Cheques y transferencias del dealer (con su estado deducido). Lee con la sesión del usuario: aplica RLS. */
export async function loadBankDocuments(
  supabase: SupabaseClient<any, any, any>,
  dealerId: string,
  filters: BankDocumentFilters = {}
): Promise<{ rows: BankDocumentRow[]; truncated: boolean }> {
  // shortcut: los estados son derivados; migrar a filtros SQL/RPC si el scan acotado de 20.000 filas alcanza este límite.
  const maxRows = filters.status ? BANK_DOCUMENTS_STATUS_SCAN_MAX_ROWS : BANK_DOCUMENTS_MAX_ROWS;
  const transactions = await readPaginatedRows((offset, end) => {
    let query = supabase.from("transactions")
      .select("id,date,created_at,document_kind,bank_account_id,document_number,reference,counterparty,beneficiary_bank,beneficiary_account,concept_id,amount,currency,note,void_reason,delivered_at,origin_type,record_status,bank_accounts(name),transaction_concepts(name)")
      .eq("dealer_id", dealerId)
      .in("document_kind", ["check", "transfer"]);
    if (filters.bankAccountId) query = query.eq("bank_account_id", filters.bankAccountId);
    if (filters.kind) query = query.eq("document_kind", filters.kind);
    if (filters.from) query = query.gte("date", filters.from);
    if (filters.to) query = query.lte("date", filters.to);
    return query.order("date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(offset, end);
  }, 1000, maxRows);
  if (filters.status && transactions.length > maxRows) throw new BankDocumentsLimitError();

  const candidates = filters.status ? transactions : transactions.slice(0, BANK_DOCUMENTS_MAX_ROWS);

  const lineBatches = await Promise.all(splitIntoChunks(candidates.map(({ id }) => id as string), 500).map(async (ids) => {
    const lines = await readPaginatedRows((offset, end) => supabase.from("bank_statement_lines")
      .select("id,matched_transaction_id,status")
      .eq("dealer_id", dealerId)
      .in("matched_transaction_id", ids)
      .order("id")
      .range(offset, end), 1000, BANK_DOCUMENTS_RECONCILIATION_LINES_MAX_ROWS);
    if (lines.length > BANK_DOCUMENTS_RECONCILIATION_LINES_MAX_ROWS) throw new BankDocumentsLimitError();
    return lines;
  }));
  const classifications = classifyBankReconciliation(
    candidates.map(({ id }) => id as string),
    lineBatches.flat()
  );

  let rows: BankDocumentRow[] = candidates.map((row) => {
    const kind = row.document_kind as BankDocumentKind;
    const deliveredAt = (row.delivered_at as string | null) ?? null;
    return {
      id: row.id as string,
      date: row.date as string,
      kind,
      bankAccountId: row.bank_account_id as string,
      bankAccountName: (row.bank_accounts as unknown as { name: string } | null)?.name ?? "-",
      number: (row.document_number as string | null) ?? null,
      reference: (row.reference as string | null) ?? null,
      beneficiary: (row.counterparty as string | null) ?? null,
      beneficiaryBank: (row.beneficiary_bank as string | null) ?? null,
      beneficiaryAccount: (row.beneficiary_account as string | null) ?? null,
      conceptId: (row.concept_id as string | null) ?? null,
      conceptName: (row.transaction_concepts as unknown as { name: string } | null)?.name ?? null,
      amount: Number(row.amount),
      currency: row.currency as string,
      note: (row.note as string | null) ?? null,
      voidReason: (row.void_reason as string | null) ?? null,
      deliveredAt,
      originType: row.origin_type as string,
      status: bankDocumentStatus({
        kind,
        recordStatus: row.record_status as string,
        deliveredAt,
        reconciled: classifications.get(row.id as string) === "conciliada"
      })
    };
  });
  if (filters.status) rows = rows.filter((row) => row.status === filters.status);
  const truncated = filters.status
    ? rows.length > BANK_DOCUMENTS_MAX_ROWS
    : transactions.length > BANK_DOCUMENTS_MAX_ROWS;
  if (truncated) rows = rows.slice(0, BANK_DOCUMENTS_MAX_ROWS);
  return { rows, truncated };
}

/** Números de cheque ya usados por cuenta (incluye anulados) para proponer el siguiente. */
export async function loadUsedCheckNumbers(
  supabase: SupabaseClient<any, any, any>,
  dealerId: string
): Promise<Map<string, string[]>> {
  const rows = await readPaginatedRows((offset, end) => supabase.from("transactions")
    .select("id,bank_account_id,document_number")
    .eq("dealer_id", dealerId)
    .eq("document_kind", "check")
    .not("document_number", "is", null)
    .order("id")
    .range(offset, end), 1000, 20_000);
  const byAccount = new Map<string, string[]>();
  for (const row of rows) {
    const accountId = row.bank_account_id as string | null;
    if (!accountId) continue;
    const list = byAccount.get(accountId) ?? [];
    list.push(row.document_number as string);
    byAccount.set(accountId, list);
  }
  return byAccount;
}
