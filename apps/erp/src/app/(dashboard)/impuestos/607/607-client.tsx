"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { fmtDate, fmtMoney } from "@/lib/format";
import { DgiiNcfSequences } from "@/components/dgii-ncf-sequences";
import type { NcfSequenceSummary } from "@/lib/dgii-ncf-sequence";
import { triggerDownload } from "@/lib/templates/excel-generator";
import { recordSalesTax607ReportAction } from "./actions";

export interface SalesTax607ReportRow {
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

interface Dgii607Preview {
  ready: boolean;
  period: string;
  records: number;
  excluded_consumo?: number;
  excluded_amount_dop?: number;
  excluded_ecf?: number;
  sequences?: NcfSequenceSummary;
  monto_facturado_dop?: number;
  itbis_dop?: number;
  otros_impuestos_dop?: number;
  total_dop?: number;
  sha256?: string;
  format_version?: string;
  issues?: string[];
  error?: string;
}

export function Sales607Client({ reports }: { reports: SalesTax607ReportRow[] }) {
  const router = useRouter();
  const [period, setPeriod] = useState("");
  const [exporting, setExporting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<Dgii607Preview | null>(null);

  useEffect(() => {
    setPeriod(new Date().toISOString().slice(0, 7));
  }, []);

  async function preview607() {
    if (!period) return toast.error("Selecciona el período del reporte");
    setPreviewing(true);
    setPreview(null);
    try {
      const response = await fetch(`/api/ncf/export607?period=${period.replace("-", "")}&preview=1`, { cache: "no-store" });
      const result = await response.json() as Dgii607Preview;
      if (!response.ok) return toast.error(result.error ?? "No se pudo validar el período 607");
      setPreview(result);
    } catch {
      toast.error("No se pudo validar el período 607. Intenta de nuevo.");
    } finally {
      setPreviewing(false);
    }
  }

  async function download607() {
    if (!period) return toast.error("Selecciona el período del reporte");
    if (!preview?.ready || preview.period !== period.replace("-", "")) return toast.error("Genera una vista previa válida antes de descargar");
    setExporting(true);
    try {
      const response = await fetch(`/api/ncf/export607?period=${period.replace("-", "")}&expected_sha256=${preview.sha256}`, { cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        return toast.error(result?.error ?? "No se pudo generar el TXT 607");
      }
      const filename = response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1] ?? `DGII_F_607_${period.replace("-", "")}.TXT`;
      triggerDownload(new Uint8Array(await response.arrayBuffer()), filename, "text/plain;charset=utf-8");
      toast.success("TXT guardado en el expediente. Prevalídalo y preséntalo en la OFV.");
      setPreview(null);
      router.refresh();
    } catch {
      toast.error("No se pudo generar el TXT 607. Intenta de nuevo.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-lg border border-info/30 bg-info/5 p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Preparar formato 607</h2>
          <p className="max-w-2xl text-xs text-muted-foreground">
            Revisa período, totales y exclusiones antes de generar el TXT. Las facturas de consumo menores a RD$250,000 se excluyen según la NG 10-18; la presentación en la Oficina Virtual es manual.
          </p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-end">
          <div className="grid min-w-0 gap-1 sm:w-auto">
            <Label htmlFor="report-period">1. Período</Label>
            <Input className="w-full sm:w-auto" id="report-period" type="month" value={period} onChange={(event) => { setPeriod(event.target.value); setPreview(null); }} required />
          </div>
          <Button className="w-full sm:w-auto" variant="outline" onClick={preview607} disabled={previewing || !period}>{previewing ? "Revisando…" : "2. Revisar período"}</Button>
          <Button className="w-full sm:w-auto" onClick={download607} disabled={exporting || !preview?.ready || preview.period !== period.replace("-", "")}>{exporting ? "Generando…" : "3. Generar y descargar TXT 607"}</Button>
          <Button className="w-full sm:w-auto" asChild variant="ghost"><Link href="/sales">Ver facturas emitidas</Link></Button>
        </div>
      </section>
      {preview?.period === period.replace("-", "") ? (
        <section aria-live="polite" className="space-y-2 rounded-lg border p-4">
          {preview.ready ? (
            <>
              <h3 className="font-semibold">Vista previa lista · {preview.records} {preview.records === 1 ? "registro" : "registros"}</h3>
              <p className="text-sm text-muted-foreground">
                Ventas: {fmtMoney(preview.monto_facturado_dop ?? 0, "DOP")} · ITBIS: {fmtMoney(preview.itbis_dop ?? 0, "DOP")} · Otros impuestos/tasas: {fmtMoney(preview.otros_impuestos_dop ?? 0, "DOP")} · Total facturado: {fmtMoney(preview.total_dop ?? 0, "DOP")}
              </p>
              {preview.excluded_consumo ? (
                <p className="text-xs text-muted-foreground">
                  Se excluyen {preview.excluded_consumo} {preview.excluded_consumo === 1 ? "factura de consumo" : "facturas de consumo"} menores a RD$250,000 ({fmtMoney(preview.excluded_amount_dop ?? 0, "DOP")}) según la NG 10-18.
                </p>
              ) : null}
              {preview.excluded_ecf ? (
                <p className="text-xs text-muted-foreground">
                  Se excluyen {preview.excluded_ecf} {preview.excluded_ecf === 1 ? "venta" : "ventas"} con comprobante electrónico (e-CF): la DGII ya {preview.excluded_ecf === 1 ? "la recibió" : "las recibió"} en línea y no va en el TXT 607.
                </p>
              ) : null}
              <DgiiNcfSequences sequences={preview.sequences} showGaps gapsNote="Un número que falta puede ser un comprobante anulado (va en el 608), de otro mes o no emitido: confírmalo antes de presentar." />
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
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <p className="text-xs font-medium text-muted-foreground sm:hidden">Acciones del expediente</p>
              <Button className="w-full sm:w-auto" asChild size="sm" variant="outline"><Link href={`/api/ncf/607/reports/${report.id}`}>Descargar TXT</Link></Button>
              {report.receipt_file_path ? <Button className="w-full sm:w-auto" asChild size="sm" variant="outline"><Link href={`/api/ncf/607/reports/${report.id}?kind=receipt`}>Descargar constancia PDF</Link></Button> : null}
              <FormDialog
                title={`Registrar validación y envío ${report.period}`}
                description="Guarda el resultado del pre-validador y la presentación manual en la OFV."
                action={recordSalesTax607ReportAction}
                submitLabel="Guardar expediente"
                hiddenInputs={[{ name: "report_id", value: report.id }]}
                trigger={<Button className="w-full sm:w-auto" size="sm">Registrar validación / OFV</Button>}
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
        )) : <p className="text-sm text-muted-foreground">Todavía no hay TXT 607 generados para este concesionario.</p>}
      </section>
    </div>
  );
}
