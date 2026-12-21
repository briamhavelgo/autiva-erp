import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { buildLedger, openingBalance } from "@/lib/journal-ledger";
import { fetchGeneralLedgerAllAccounts, fetchLedgerData, type GeneralLedgerAccountBlock } from "@/lib/journal-query";
import { buildLedgerCsv, buildLedgerXlsx, LedgerExportPdf } from "@/lib/journal-ledger-export";

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const accountId = url.searchParams.get("account_id") ?? "";
  const format = url.searchParams.get("format") ?? "csv";

  const [{ data: profile }, { data: dealer }] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document").eq("id", dealerId).maybeSingle()
  ]);

  let blocks: GeneralLedgerAccountBlock[] = [];
  if (accountId && accountId !== "all") {
    const { data: account } = await supabase
      .from("accounting_accounts")
      .select("id, code, name, type")
      .eq("dealer_id", dealerId)
      .eq("id", accountId)
      .maybeSingle();
    if (!account) return new Response("Cuenta no encontrada", { status: 404 });
    const data = await fetchLedgerData(supabase, dealerId, account.id, { from, to });
    const ledger = buildLedger(account.type, openingBalance(account.type, data.priorDebitCents, data.priorCreditCents), data.lines);
    blocks = [{
      account,
      ledger,
      sourceByLine: new Map(data.lines.map((line) => [line.lineId, { sourceType: line.sourceType, sourceId: line.sourceId }]))
    }];
  } else {
    const all = await fetchGeneralLedgerAllAccounts(supabase, dealerId, { from, to });
    blocks = all.accounts;
  }

  const dealerHeader = {
    name: dealer?.legal_name || dealer?.name || "Concesionario",
    rnc: dealer?.issuer_document || dealer?.rnc || null,
    currency: profile?.base_currency ?? "DOP"
  };
  const periodLabel = from || to ? `${from || "Inicio"} – ${to || "Actualidad"}` : "Todos";

  if (format === "xlsx") {
    const file = XLSX.write(buildLedgerXlsx(blocks, dealerHeader, periodLabel), { bookType: "xlsx", type: "array" });
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="libro-mayor.xlsx"',
        "Cache-Control": "private, no-store"
      }
    });
  }
  if (format === "pdf") {
    const pdf = await renderToBuffer(<LedgerExportPdf blocks={blocks} dealerHeader={dealerHeader} periodLabel={periodLabel} />);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="libro-mayor.pdf"',
        "Cache-Control": "private, no-store"
      }
    });
  }

  const csv = buildLedgerCsv(blocks, dealerHeader, periodLabel);
  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="libro-mayor.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
