import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import {
  BANK_DOCUMENT_KIND_LABELS,
  BANK_DOCUMENT_STATUS_LABELS,
  toBankDocumentsCsv,
  type BankDocumentKind,
  type BankDocumentStatus
} from "@/lib/bank-documents";
import {
  BANK_DOCUMENTS_LIMIT_MESSAGE,
  isBankDocumentsLimitError,
  isIsoDate,
  loadBankDocuments
} from "@/lib/bank-documents-server";

function privateResponse(body: BodyInit | null, init: ResponseInit = {}): Response {
  return new Response(body, {
    ...init,
    headers: { "Cache-Control": "private, no-store", ...init.headers }
  });
}

function pick<T extends string>(value: string | null, allowed: Record<T, string>): T | null {
  return value && Object.prototype.hasOwnProperty.call(allowed, value) ? (value as T) : null;
}

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) return privateResponse("No autorizado", { status: 403 });

  const params = new URL(request.url).searchParams;
  const rawKind = params.get("kind");
  const rawStatus = params.get("status");
  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const account = params.get("account");
  const kind = pick<BankDocumentKind>(rawKind, BANK_DOCUMENT_KIND_LABELS);
  const status = pick<BankDocumentStatus>(rawStatus, BANK_DOCUMENT_STATUS_LABELS);
  if ((rawKind && !kind) || (rawStatus && !status)) return privateResponse("Parámetros inválidos", { status: 400 });
  if ((rawFrom && !isIsoDate(rawFrom)) || (rawTo && !isIsoDate(rawTo)) || (rawFrom && rawTo && rawFrom > rawTo)) {
    return privateResponse("Parámetros inválidos", { status: 400 });
  }
  if (account && !/^[0-9a-f-]{36}$/i.test(account)) return privateResponse("Parámetros inválidos", { status: 400 });

  try {
    const supabase = await createSupabaseServerClient();
    const { rows, truncated } = await loadBankDocuments(supabase, session.profile.dealer_id!, {
      bankAccountId: account,
      kind,
      status,
      from: rawFrom,
      to: rawTo
    });
    if (truncated) {
      return privateResponse(BANK_DOCUMENTS_LIMIT_MESSAGE, { status: 413 });
    }
    const csv = toBankDocumentsCsv(rows.map((row) => ({
      date: row.date,
      kind: row.kind,
      bankAccount: row.bankAccountName,
      number: row.number,
      reference: row.reference,
      beneficiary: row.beneficiary,
      beneficiaryBank: row.beneficiaryBank,
      beneficiaryAccount: row.beneficiaryAccount,
      concept: row.conceptName,
      amount: row.amount,
      currency: row.currency,
      status: row.status
    })));
    return privateResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cheques-y-transferencias.csv"`
      }
    });
  } catch (error) {
    if (isBankDocumentsLimitError(error)) return privateResponse(BANK_DOCUMENTS_LIMIT_MESSAGE, { status: 413 });
    return privateResponse("No se pudo generar el export", { status: 500 });
  }
}
