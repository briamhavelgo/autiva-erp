import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { DgiiReportPanel } from "@/components/dgii-report-panel";
import { recordDgiiReportStatusAction } from "../dgii-report-actions";

export default async function Ncf608Page() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.dgii_reports")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const { data: reports, error: reportsError } = await supabase.from("sales_tax_608_reports")
    .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
    .eq("dealer_id", dealerId)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (reportsError) throw new Error("No se pudo cargar el historial del 608.");

  return (
    <div className="space-y-5">
      <header className="min-w-0 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="min-w-0 break-words text-xl font-semibold leading-tight sm:text-2xl">Comprobantes anulados</h1>
          <span className="shrink-0 rounded-full border bg-muted px-2.5 py-1 text-xs font-medium">DGII · 608</span>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">Genera el archivo mensual con los NCF anulados y el motivo de la anulación.</p>
      </header>
      <section className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 p-4 text-xs text-muted-foreground">
        <p>Las anulaciones se registran desde la factura: ábrela y usa <b>Anular NCF</b> (bloqueado si la venta tiene cobros).</p>
        <p>Los comprobantes electrónicos (e-CF) se anulan con el servicio de anulación de la DGII y no entran al TXT 608.</p>
        <Link className="inline-flex font-medium text-foreground underline-offset-4 hover:underline" href="/sales">Ver ventas y anular un NCF</Link>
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
