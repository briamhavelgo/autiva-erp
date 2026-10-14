import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { DgiiReportPanel } from "@/components/dgii-report-panel";
import { recordDgiiReportStatusAction } from "../dgii-report-actions";

export default async function Ncf608Page() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const { data: reports, error: reportsError } = await supabase.from("sales_tax_608_reports")
    .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
    .eq("dealer_id", dealerId)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (reportsError) throw new Error("No se pudo cargar el historial del 608.");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Comprobantes anulados DGII · 608"
        description="Genera el archivo mensual con los NCF anulados y el motivo de la anulación."
      />
      <section className="rounded-lg border border-warning/30 bg-warning/5 p-4 text-xs text-muted-foreground">
        Las anulaciones se registran desde la factura: ábrela y usa <b>Anular NCF</b> (bloqueado si la venta tiene cobros).
        Los comprobantes electrónicos (e-CF) se anulan con el servicio de anulación de la DGII y no entran al TXT 608.
        <Link className="ml-1 underline-offset-4 hover:underline" href="/sales">Ver ventas</Link>
      </section>
      <DgiiReportPanel
        kind="608"
        description="El 608 reporta los NCF anulados del período (mes de la anulación): NCF, fecha del comprobante y motivo oficial 1–10. La presentación en la Oficina Virtual es manual."
        reports={(reports ?? []).map((report) => ({ ...report, record_count: Number(report.record_count) }))}
        action={recordDgiiReportStatusAction}
      />
    </div>
  );
}
