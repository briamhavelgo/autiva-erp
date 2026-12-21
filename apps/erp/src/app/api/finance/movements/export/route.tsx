import * as XLSX from "xlsx";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { classifyBankReconciliation } from "@/lib/bank-reconciliation-classification";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import {
  buildFinanceMovementExport,
  toFinanceMovementsCsv,
  type FinanceMovement
} from "@/lib/finance-movements-export";

const MAX_ROWS = 10_000;

function isDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function privateResponse(body: BodyInit | null, init: ResponseInit = {}): Response {
  return new Response(body, {
    ...init,
    headers: { "Cache-Control": "private, no-store", ...init.headers }
  });
}

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) return privateResponse("No autorizado", { status: 403 });

  const params = new URL(request.url).searchParams;
  const accountId = params.get("bank_account_id");
  const from = params.get("from");
  const to = params.get("to");
  const format = params.get("format") ?? "csv";
  if (!accountId || !isDate(from) || !isDate(to) || from.slice(0, 7) !== to.slice(0, 7) || from > to) {
    return privateResponse("Parámetros inválidos", { status: 400 });
  }
  if (format !== "csv" && format !== "xlsx") return privateResponse("Formato inválido", { status: 400 });

  try {
    const supabase = await createSupabaseServerClient();
    const dealerId = session.profile.dealer_id!;
    const { data: account, error: accountError } = await supabase.from("bank_accounts").select("*")
      .eq("dealer_id", dealerId).eq("id", accountId).maybeSingle();
    if (accountError) return privateResponse("No se pudo leer la cuenta", { status: 500 });
    if (!account) return privateResponse("Cuenta no encontrada", { status: 404 });

    const transactions = await readPaginatedRows((offset, end) => supabase.from("transactions")
      .select("id,date,created_at,type,document_kind,amount,document_number,ncf,reference,category,note,counterparty,record_status,transaction_concepts(name)")
      .eq("dealer_id", dealerId).eq("bank_account_id", accountId)
      .order("date").order("created_at").order("id")
      .range(offset, end), 1000, MAX_ROWS);
    if (transactions.length > MAX_ROWS) {
      return privateResponse("El historial de la cuenta supera el máximo de 10,000 filas", { status: 413 });
    }
    const matchedLineBatches = await Promise.all(splitIntoChunks(
      transactions.map(({ id }) => id),
      1000
    ).map((transactionIds) => readPaginatedRows((offset, end) => supabase.from("bank_statement_lines")
      .select("id,matched_transaction_id,status")
      .eq("dealer_id", dealerId)
      .in("matched_transaction_id", transactionIds)
      .order("id")
      .range(offset, end), 1000, MAX_ROWS)));
    const matchedLines = matchedLineBatches.flat();
    if (matchedLines.length > MAX_ROWS) {
      return privateResponse("El historial de la cuenta supera el máximo de 10,000 filas", { status: 413 });
    }
    const classifications = classifyBankReconciliation(
      transactions.map(({ id }) => id),
      matchedLines
    );
    const movements: FinanceMovement[] = transactions.map(({ transaction_concepts: concept, ...transaction }) => ({
      ...transaction,
      concept_name: concept?.name ?? null,
      reconciled: classifications.get(transaction.id) === "conciliada",
      reconciliationConflict: classifications.get(transaction.id) === "en conflicto"
    }));
    const { opening_balance_cents: openingBalanceCents, name } = account;
    const result = buildFinanceMovementExport({
      openingBalanceCents,
      from,
      to,
      priorMovements: movements.filter((movement) => movement.date < from),
      movements
    });
    const filenamePart = name.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "cuenta";
    const filename = `movimientos-${filenamePart}-${from.slice(0, 7)}`;
    if (format === "xlsx") {
      const rows = result.rows.map(({ date, type, number, reference, concept, counterparty, debit, credit, balance, status, reconciled }) =>
        [date, type, number, reference, concept, counterparty, debit, credit, balance, status, reconciled]
      );
      const worksheet = XLSX.utils.aoa_to_sheet([
        ["Fecha", "Tipo", "Número", "Referencia", "Concepto", "Beneficiario", "Débito", "Crédito", "Saldo corrido", "Estado", "Conciliado"],
        ...rows
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Movimientos");
      const file = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      return privateResponse(new Uint8Array(file), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}.xlsx"`
        }
      });
    }
    return privateResponse("\uFEFF" + toFinanceMovementsCsv(result.rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.csv"`
      }
    });
  } catch {
    return privateResponse("No se pudo generar el export", { status: 500 });
  }
}
