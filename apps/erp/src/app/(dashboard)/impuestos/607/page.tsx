import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Sales607Client } from "./607-client";

export default async function Ncf607Page() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.sales_report")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const { data: reports, error: reportsError } = await supabase.from("sales_tax_607_reports")
    .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
    .eq("dealer_id", dealerId)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (reportsError) throw new Error("No se pudo cargar el historial del 607.");

  return (
    <div className="space-y-5">
      <PageHeader title="Ventas DGII · 607" description="Genera el archivo mensual de ventas desde las facturas emitidas." />
      <Sales607Client
        reports={(reports ?? []).map((report) => ({
          ...report,
          record_count: Number(report.record_count)
        }))}
      />
    </div>
  );
}
