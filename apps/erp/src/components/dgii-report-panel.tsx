"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { DgiiNcfSequences } from "@/components/dgii-ncf-sequences";
import { fmtDate, fmtMoney } from "@/lib/format";
import type { NcfSequenceSummary } from "@/lib/dgii-ncf-sequence";
import { CANCELLATION_TYPE_LABELS } from "@/lib/dgii-608-types";
import { triggerDownload } from "@/lib/templates/excel-generator";
import type { ActionResult } from "@/lib/use-toast-action";

export interface DgiiReportRow {
  id: string;
  period: string;
  format_version: string;
  sha256: string;
  record_count: number;
  generated_at: string;
  prevalidation_status: string;
  prevalidation_notes: string | null;
  prevalidated_at: string | null;
  submission_status: string;
  ofv_reference: string | null;
  submission_notes: string | null;
  submitted_at: string | null;
  receipt_file_path: string | null;
}

const PREVALIDATION_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  passed: "Aprobado",
  failed: "Con errores"
};

const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  not_submitted: "No presentado",
  submitted: "Presentado",
  rejected: "Rechazado"
};

interface DgiiPreview {
  ready: boolean;
  period: string;
  records: number;
  excluded_ecf?: number;
  sequences?: NcfSequenceSummary;
  /** Comprobantes anulados incluidos en el 608, con su motivo oficial (1–10). */
  cancellations?: Array<{ ncf: string; issue_date: string; cancellation_type: number }>;
  amount_dop?: number;
  isr_dop?: number;
  sha256?: string;
  format_version?: string;
  issues?: string[];
  error?: string;
}

export function DgiiReportPanel({
  kind,
  description,
  reports,
  action
}: {
  kind: "608" | "609";
  description: string;
  reports: DgiiReportRow[];
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [period, setPeriod] = useState("");
  const [exporting, setExporting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<DgiiPreview | null>(null);

  useEffect(() => {
    setPeriod(new Date().toISOString().slice(0, 7));
  }, []);

  async function runPreview() {
    if (!period) return toast.error("Selecciona el período del reporte");
    setPreviewing(true);
    setPreview(null);
    try {
      const response = await fetch(`/api/ncf/export${kind}?period=${period.replace("-", "")}&preview=1`, { cache: "no-store" });
      const result = await response.json() as DgiiPreview;
      if (!response.ok) return toast.error(result.error ?? `No se pudo validar el período ${kind}`);
      setPreview(result);
    } catch {
      toast.error(`No se pudo validar el período ${kind}. Intenta de nuevo.`);
    } finally {
      setPreviewing(false);
    }
  }

  async function download() {
    if (!period) return toast.error("Selecciona el período del reporte");
    if (!preview?.ready || preview.period !== period.replace("-", "")) return toast.error("Genera una vista previa válida antes de descargar");
    setExporting(true);
    try {
      const response = await fetch(`/api/ncf/export${kind}?period=${period.replace("-", "")}&expected_sha256=${preview.sha256}`, { cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        return toast.error(result?.error ?? `No se pudo generar el TXT ${kind}`);
      }
      const filename = response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1] ?? `DGII_F_${kind}_${period.replace("-", "")}.TXT`;
      triggerDownload(new Uint8Array(await response.arrayBuffer()), filename, "text/plain;charset=utf-8");
      toast.success("TXT guardado en el expediente. Prevalídalo y preséntalo en la OFV.");
      setPreview(null);
      router.refresh();
    } catch {
      toast.error(`No se pudo generar el TXT ${kind}. Intenta de nuevo.`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-lg border border-info/30 bg-info/5 p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Preparar formato {kind}</h2>
          <p className="max-w-2xl text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <Label htmlFor={`report-period-${kind}`}>Período</Label>
            <Input id={`report-period-${kind}`} type="month" value={period} onChange={(event) => { setPeriod(event.target.value); setPreview(null); }} required />
          </div>
          <Button variant="outline" onClick={runPreview} disabled={previewing || !period}>{previewing ? "Revisando…" : "Vista previa"}</Button>
          <Button onClick={download} disabled={exporting || !preview?.ready || preview.period !== period.replace("-", "")}>{exporting ? "Generando…" : `Descargar TXT ${kind}`}</Button>
        </div>
      </section>
      {preview?.period === period.replace("-", "") ? (
        <section aria-live="polite" className="space-y-2 rounded-lg border p-4">
          {preview.ready ? (
            <>
              <h3 className="font-semibold">Vista previa lista · {preview.records} {preview.records === 1 ? "registro" : "registros"}</h3>
              {kind === "609" ? (
                <p className="text-sm text-muted-foreground">
                  Monto facturado: {fmtMoney(preview.amount_dop ?? 0, "DOP")} · ISR retenido: {fmtMoney(preview.isr_dop ?? 0, "DOP")}
                </p>
              ) : null}
              {kind === "608" && preview.excluded_ecf ? (
                <p className="text-xs text-muted-foreground">
                  Se excluyen {preview.excluded_ecf} {preview.excluded_ecf === 1 ? "anulación" : "anulaciones"} de comprobantes electrónicos: su anulación se tramita con el servicio de anulación e-CF de la DGII.
                </p>
              ) : null}
              {kind === "608" ? <DgiiNcfSequences sequences={preview.sequences} showGaps={false} gapsNote="En el 608 solo se listan los NCF anulados: los números entre uno y otro no son faltantes." /> : null}
              {kind === "608" && preview.cancellations?.length ? (
                <div className="space-y-1 rounded-md border bg-muted/30 p-3">
                  <h4 className="text-sm font-semibold">Comprobantes anulados</h4>
                  <ul className="space-y-0.5 text-xs">
                    {preview.cancellations.map((cancellation) => (
                      <li key={cancellation.ncf}>
                        <span className="font-mono font-semibold">{cancellation.ncf}</span> · {cancellation.issue_date} · Motivo {CANCELLATION_TYPE_LABELS[cancellation.cancellation_type] ?? cancellation.cancellation_type}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="break-all text-xs text-muted-foreground">Formato {preview.format_version} · Período {preview.period} · SHA-256 {preview.sha256}</p>
            </>
          ) : (
            <>
              <h3 className="font-semibold">No se puede generar el TXT todavía</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{(preview.issues ?? [preview.error ?? "Revisa los datos del período."]).map((issue) => <li key={issue}>{issue}</li>)}</ul>
            </>
          )}
        </section>
      ) : null}
      <section className="space-y-3 rounded-lg border p-4">
        <div>
          <h2 className="font-semibold">Historial y presentación</h2>
          <p className="text-sm text-muted-foreground">Cada TXT queda archivado por separado con su hash, período y persona que lo generó.</p>
        </div>
        {reports.length ? reports.map((report) => (
          <article key={report.id} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{report.period} · {report.record_count} {report.record_count === 1 ? "registro" : "registros"}</p>
              <p className="text-xs text-muted-foreground">Generado {fmtDate(report.generated_at)} · Formato {report.format_version} · SHA-256 {report.sha256.slice(0, 16)}…</p>
              <p className="text-xs">Prevalidación: {PREVALIDATION_STATUS_LABELS[report.prevalidation_status] ?? report.prevalidation_status} · OFV: {SUBMISSION_STATUS_LABELS[report.submission_status] ?? report.submission_status}{report.ofv_reference ? ` · ${report.ofv_reference}` : ""}</p>
              {report.receipt_file_path ? <Link className="text-xs underline-offset-4 hover:underline" href={`/api/ncf/${kind}/reports/${report.id}?kind=receipt`}>Descargar constancia</Link> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" variant="outline"><Link href={`/api/ncf/${kind}/reports/${report.id}`}>Descargar TXT</Link></Button>
              <FormDialog
                title={`Registrar validación y envío ${report.period}`}
                description="Guarda el resultado del pre-validador y la presentación manual en la OFV."
                action={action}
                submitLabel="Guardar expediente"
                hiddenInputs={[{ name: "report_kind", value: kind }, { name: "report_id", value: report.id }]}
                trigger={<Button size="sm">Actualizar estado</Button>}
              >
                <div className="grid gap-3">
                  <div className="grid gap-2"><Label htmlFor={`prevalidation-${report.id}`}>Resultado del pre-validador</Label><select id={`prevalidation-${report.id}`} name="prevalidation_status" defaultValue={report.prevalidation_status} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="pending">Pendiente</option><option value="passed">Aprobado</option><option value="failed">Con errores</option></select></div>
                  <div className="grid gap-2"><Label htmlFor={`prevalidation-notes-${report.id}`}>Observaciones de prevalidación</Label><Input id={`prevalidation-notes-${report.id}`} name="prevalidation_notes" maxLength={2000} defaultValue={report.prevalidation_notes ?? ""} /></div>
                  <div className="grid gap-2"><Label htmlFor={`submission-${report.id}`}>Estado OFV</Label><select id={`submission-${report.id}`} name="submission_status" defaultValue={report.submission_status} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="not_submitted">No presentado</option><option value="submitted">Presentado</option><option value="rejected">Rechazado</option></select></div>
                  <div className="grid gap-2"><Label htmlFor={`ofv-reference-${report.id}`}>Número o referencia OFV</Label><Input id={`ofv-reference-${report.id}`} name="ofv_reference" maxLength={200} defaultValue={report.ofv_reference ?? ""} /></div>
                  <div className="grid gap-2"><Label htmlFor={`submitted-at-${report.id}`}>Fecha de presentación</Label><Input id={`submitted-at-${report.id}`} name="submitted_at" type="date" defaultValue={report.submitted_at?.slice(0, 10) ?? ""} /></div>
                  <div className="grid gap-2"><Label htmlFor={`submission-notes-${report.id}`}>Observaciones OFV</Label><Input id={`submission-notes-${report.id}`} name="submission_notes" maxLength={2000} defaultValue={report.submission_notes ?? ""} /></div>
                  <div className="grid gap-2"><Label htmlFor={`receipt-${report.id}`}>Constancia (PDF, JPG o PNG)</Label><Input id={`receipt-${report.id}`} name="receipt_file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" /></div>
                </div>
              </FormDialog>
            </div>
          </article>
        )) : <p className="text-sm text-muted-foreground">Todavía no hay TXT {kind} generados para este concesionario.</p>}
      </section>
    </div>
  );
}
