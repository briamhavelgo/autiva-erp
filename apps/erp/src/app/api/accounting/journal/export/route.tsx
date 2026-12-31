import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { fetchJournalForExport } from "@/lib/journal-query";
import { buildJournalCsv, buildJournalXlsx, JournalExportPdf } from "@/lib/journal-ledger-export";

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
  const format = url.searchParams.get("format") ?? "csv";

  const [{ data: profile }, { data: dealer }, journal] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document").eq("id", dealerId).maybeSingle(),
    fetchJournalForExport(supabase, dealerId, {
      from,
      to,
      sourceType: url.searchParams.get("source_type") ?? undefined,
      status: url.searchParams.get("status") || "all",
      accountId: url.searchParams.get("account_id") ?? undefined,
      orderId: url.searchParams.get("order_id") ?? undefined,
      vehicleId: url.searchParams.get("vehicle_id") ?? undefined,
      entryId: url.searchParams.get("entry_id") ?? undefined
    })
  ]);

  const dealerHeader = {
    name: dealer?.legal_name || dealer?.name || "Concesionario",
    rnc: dealer?.issuer_document || dealer?.rnc || null,
    currency: profile?.base_currency ?? "DOP"
  };
  const periodLabel = from || to ? `${from || "Inicio"} – ${to || "Actualidad"}` : "Todos";

  if (format === "xlsx") {
    const file = XLSX.write(buildJournalXlsx(journal.entries, dealerHeader, periodLabel), { bookType: "xlsx", type: "array" });
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="libro-diario.xlsx"',
        "Cache-Control": "private, no-store"
      }
    });
  }
  if (format === "pdf") {
    const pdf = await renderToBuffer(<JournalExportPdf entries={journal.entries} dealerHeader={dealerHeader} periodLabel={periodLabel} />);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="libro-diario.pdf"',
        "Cache-Control": "private, no-store"
      }
    });
  }

  const csv = buildJournalCsv(journal.entries, dealerHeader, periodLabel);
  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="libro-diario.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
