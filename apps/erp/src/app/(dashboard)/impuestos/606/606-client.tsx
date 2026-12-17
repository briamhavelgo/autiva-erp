"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { DgiiNcfSequences } from "@/components/dgii-ncf-sequences";
import { fmtDate, fmtMoney } from "@/lib/format";
import { triggerDownload } from "@/lib/templates/excel-generator";
import type { Dgii606DocumentIssue } from "@/lib/dgii-606";
import type { NcfSequenceSummary } from "@/lib/dgii-ncf-sequence";
import { recordSupplierTax606ReportAction, updateSupplierEcfStatusAction, voidSupplierTaxDocumentAction, voidSupplierTaxPaymentAction } from "./actions";

export interface SupplierTaxDocumentRow {
  id: string;
  ncf: string;
  /** Clasificación por NCF: factura, nota de crédito (B04, E34) o nota de débito (B03, E33). */
  kind: string;
  modified_ncf: string | null;
  supplier_name: string;
  issue_date: string;
  currency: string;
  total: number;
  ecf_status: string;
  record_status: string;
  source_mime: string;
  exchange_rate: number;
}

export interface SupplierTaxPaymentRow {
  id: string;
  document_id: string;
  payment_id: string | null;
  paid_at: string;
  amount_paid: number;
  currency: string;
  itbis_retained: number;
  isr_retained: number;
  record_status: string;
  void_reason: string | null;
}

export interface SupplierTax606ReportRow {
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

const ECF_STATUS_LABELS: Record<string, string> = {
  pending_review: "e-CF pendiente de verificación manual",
  accepted: "e-CF marcado manualmente como aceptado",
  rejected: "e-CF marcado manualmente como rechazado"
};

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

interface Dgii606Preview {
  ready: boolean;
  period: string;
  records: number;
  total_amount_dop?: number;
  itbis_dop?: number;
  /** Cantidad y total por tipo de comprobante (B01, B11, E31…); las notas de crédito restan. */
  by_type?: Array<{ type: string; count: number; totalAmount: number; itbis: number }>;
  sequences?: NcfSequenceSummary;
  sha256?: string;
  confirmation_sha256?: string;
  format_version?: string;
  issues?: string[];
  /** Facturas con errores, para poder dejarlas fuera del archivo y seguir con el resto. */
  failures?: Dgii606DocumentIssue[];
  /** Facturas con errores que quedaron fuera del archivo de esta vista previa. */
  excluded?: Dgii606DocumentIssue[];
  error?: string;
}

interface Export606Request {
  period: string;
  preview?: boolean;
  excludedIds?: string[];
  expected_sha256?: string;
  expected_confirmation_sha256?: string;
}

export function Ncf606Client({
  documents,
  payments,
  reports,
  role,
  listPeriod,
  listNotice
}: {
  documents: SupplierTaxDocumentRow[];
  payments: SupplierTaxPaymentRow[];
  reports: SupplierTax606ReportRow[];
  role: string;
  /** Mes (AAAA-MM) por el que se filtra la lista de facturas; vacío = las más recientes. */
  listPeriod: string;
  /** Aviso cuando la lista de recientes no muestra todas las facturas. */
  listNotice: string | null;
}) {
  const router = useRouter();
  const [period, setPeriod] = useState("");
  const [exporting, setExporting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<Dgii606Preview | null>(null);
  // Facturas con errores que ya se dejaron fuera de la vista previa actual, y las marcadas para dejar fuera ahora.
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setPeriod(new Date().toISOString().slice(0, 7));
  }, []);

  const paymentSummary = useMemo(() => {
    const map = new Map<string, SupplierTaxPaymentRow[]>();
    for (const payment of payments) {
      const list = map.get(payment.document_id) ?? [];
      list.push(payment);
      map.set(payment.document_id, list);
    }
    return map;
  }, [payments]);

  const columns: Column<SupplierTaxDocumentRow>[] = [
    { key: "ncf", header: "NCF / e-NCF", sortValue: (row) => row.ncf, cell: (row) => (
      <Link className="font-mono text-xs underline-offset-4 hover:underline" href={`/finance/expenses/${row.id}`}>
        {row.ncf}
        {row.kind === "credit_note" || row.kind === "debit_note" ? <span className="ml-2 font-sans text-muted-foreground">{row.kind === "credit_note" ? "Nota de crédito" : "Nota de débito"}{row.modified_ncf ? ` de ${row.modified_ncf}` : ""}</span> : null}
      </Link>
    ) },
    { key: "supplier", header: "Proveedor", sortValue: (row) => row.supplier_name, cell: (row) => row.supplier_name },
    { key: "issue_date", header: "Fecha", sortValue: (row) => row.issue_date, cell: (row) => fmtDate(row.issue_date) },
    { key: "total", header: "Total", className: "text-right", sortValue: (row) => row.total, cell: (row) => (row.kind === "credit_note" ? `-${fmtMoney(row.total, row.currency)}` : fmtMoney(row.total, row.currency)) },
    { key: "source", header: "Soporte", cell: (row) => <Link className="underline-offset-4 hover:underline" href={`/api/ncf/606/source/${row.id}`} target="_blank" rel="noreferrer">Abrir</Link> },
    {
      key: "status",
      header: "Estado",
      cell: (row) => row.record_status === "voided" ? "Anulado en Autiva" : row.ncf.startsWith("E") ? (ECF_STATUS_LABELS[row.ecf_status] ?? row.ecf_status) : "Registrado"
    },
    {
      key: "payments",
      header: "Pagos/retenciones",
      mobileFullWidth: true,
      cell: (row) => {
        const events = paymentSummary.get(row.id) ?? [];
        const active = events.filter((item) => item.record_status === "active");
        if (!events.length) return "Sin pagos";
        return (
          <details className="text-xs">
            <summary className="cursor-pointer">{active.length} activos / {events.length} totales</summary>
            <div className="mt-2 space-y-2">
              {events.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between gap-2 rounded border p-2">
                  <span>
                    {fmtDate(payment.paid_at)} · ITBIS {fmtMoney(payment.itbis_retained, row.currency)} · ISR {fmtMoney(payment.isr_retained, row.currency)}
                    {payment.payment_id ? <> · <Link className="underline-offset-4 hover:underline" href="/finance">Finanzas</Link></> : null}
                  </span>
                  {payment.record_status === "active" ? (
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {payment.itbis_retained > 0 || payment.isr_retained > 0 ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/api/ncf/606/retentions/${payment.id}`} target="_blank" rel="noreferrer">Constancia PDF</Link>
                        </Button>
                      ) : null}
                      <FormDialog
                        title="Anular pago registrado"
                        description="Anula el evento fiscal y, si está vinculado, el registro de Finanzas y su aplicación a CxP. Conserva el historial."
                        action={voidSupplierTaxPaymentAction}
                        submitLabel="Anular pago"
                        hiddenInputs={[{ name: "payment_id", value: payment.id }]}
                        trigger={<Button size="sm" variant="ghost">Anular</Button>}
                      >
                        <div className="grid gap-2"><Label htmlFor={`void-payment-${payment.id}`}>Motivo *</Label><Input id={`void-payment-${payment.id}`} name="reason" minLength={5} required /></div>
                      </FormDialog>
                    </div>
                  ) : <span className="text-muted-foreground">Anulado: {payment.void_reason}</span>}
                </div>
              ))}
            </div>
          </details>
        );
      }
    },
    {
      key: "actions",
      header: "Acciones",
      className: "text-right",
      cell: (row) => row.record_status === "voided" ? "-" : (
        <div className="flex justify-end gap-2">
          <RoleGate role={role} module="ncf">
            {row.ncf.startsWith("E") ? (
              <FormDialog
                title="Registrar estado del e-CF"
                description="Registra manualmente el estado del comprobante. Esto no consulta ni confirma una respuesta de DGII. Solo los e-CF marcados como aceptados entran al archivo 606."
                action={updateSupplierEcfStatusAction}
                submitLabel="Guardar estado"
                hiddenInputs={[{ name: "document_id", value: row.id }]}
                trigger={<Button size="sm" variant="outline">Estado e-CF</Button>}
              >
                <div className="grid gap-2">
                  <Label>Estado *</Label>
                  <Select name="ecf_status" defaultValue={row.ecf_status === "not_applicable" ? "pending_review" : row.ecf_status}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending_review">Pendiente de verificación manual</SelectItem>
                      <SelectItem value="accepted">Marcado manualmente como aceptado</SelectItem>
                      <SelectItem value="rejected">Marcado manualmente como rechazado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`ecf-track-${row.id}`}>TrackID (opcional)</Label>
                  <Input id={`ecf-track-${row.id}`} name="ecf_track_id" maxLength={200} />
                  <p className="text-xs text-muted-foreground">Déjalo vacío para conservar el TrackID actual.</p>
                </div>
              </FormDialog>
            ) : null}
            <FormDialog
              title="Anular registro interno"
              description="No anula el NCF ante DGII. Conserva el historial y excluye este registro de nuevos reportes."
              action={voidSupplierTaxDocumentAction}
              submitLabel="Anular registro"
              hiddenInputs={[{ name: "document_id", value: row.id }]}
              trigger={<Button size="sm" variant="destructive">Anular</Button>}
            >
              <div className="grid gap-2">
                <Label htmlFor={`void-reason-${row.id}`}>Motivo *</Label>
                <Input id={`void-reason-${row.id}`} name="reason" minLength={5} required />
              </div>
            </FormDialog>
          </RoleGate>
        </div>
      )
    }
  ];

  async function preview606(excludeIds: string[] = []) {
    if (!period) return toast.error("Selecciona el período del reporte");
    setPreviewing(true);
    setPreview(null);
    setSelectedIds([]);
    try {
      const body: Export606Request = {
        period: period.replace("-", ""),
        preview: true,
        ...(excludeIds.length ? { excludedIds: excludeIds } : {})
      };
      const response = await fetch("/api/ncf/export606", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store"
      });
      const result = await response.json() as Dgii606Preview;
      if (!response.ok) return toast.error(result.error ?? "No se pudo validar el período 606");
      setExcludedIds(result.ready ? (result.excluded?.map((item) => item.document_id) ?? []) : excludeIds);
      setPreview(result);
    } catch {
      toast.error("No se pudo validar el período 606. Intenta de nuevo.");
    } finally {
      setPreviewing(false);
    }
  }

  async function download606() {
    if (!period) return toast.error("Selecciona el período del reporte");
    if (!preview?.ready || preview.period !== period.replace("-", "")) return toast.error("Genera una vista previa válida antes de descargar");
    if (!preview.sha256 || !preview.confirmation_sha256) return toast.error("La vista previa no incluye las huellas requeridas. Genera una nueva.");
    const leftOut = preview.excluded ?? [];
    if (leftOut.length && !window.confirm(`El archivo NO incluye ${leftOut.length} ${leftOut.length === 1 ? "factura con errores" : "facturas con errores"} (${leftOut.map((item) => item.ncf).join(", ")}). Tendrás que corregirlas y declararlas aparte. ¿Descargar de todos modos?`)) return;
    setExporting(true);
    try {
      const body: Export606Request = {
        period: period.replace("-", ""),
        ...(leftOut.length ? { excludedIds: leftOut.map((item) => item.document_id) } : {}),
        expected_sha256: preview.sha256,
        expected_confirmation_sha256: preview.confirmation_sha256
      };
      const response = await fetch("/api/ncf/export606", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store"
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        return toast.error(result?.error ?? "No se pudo generar el TXT 606");
      }
      const filename = response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1] ?? `DGII_F_606_${period.replace("-", "")}.TXT`;
      triggerDownload(new Uint8Array(await response.arrayBuffer()), filename, "text/plain;charset=utf-8");
      toast.success("TXT guardado en el expediente. Prevalídalo y preséntalo en la OFV.");
      setPreview(null);
      router.refresh();
    } catch {
      toast.error("No se pudo generar el TXT 606. Intenta de nuevo.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-lg border border-info/30 bg-info/5 p-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Preparar formato 606</h2>
          <p className="max-w-2xl text-xs text-muted-foreground">Revisa período, totales y excepciones antes de generar el TXT. La presentación en la Oficina Virtual es manual.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <Label htmlFor="report-period">Período</Label>
            <Input id="report-period" type="month" value={period} onChange={(event) => { setPeriod(event.target.value); setPreview(null); setExcludedIds([]); setSelectedIds([]); }} required />
          </div>
          <Button variant="outline" onClick={() => preview606()} disabled={previewing || !period}>{previewing ? "Revisando…" : "Vista previa"}</Button>
          <Button onClick={download606} disabled={exporting || !preview?.ready || preview.period !== period.replace("-", "")}>{exporting ? "Generando…" : "Descargar TXT 606"}</Button>
          <Link className="text-sm underline-offset-4 hover:underline" href="/finance">Registrar pagos desde Finanzas</Link>
        </div>
      </section>
      {preview?.period === period.replace("-", "") ? (
        <section aria-live="polite" className="space-y-2 rounded-lg border p-4">
          {preview.ready ? (
            <>
              <h3 className="font-semibold">Vista previa lista · {preview.records} {preview.records === 1 ? "registro" : "registros"}</h3>
              <p className="text-sm text-muted-foreground">Monto facturado: {fmtMoney(preview.total_amount_dop ?? 0, "DOP")} · ITBIS: {fmtMoney(preview.itbis_dop ?? 0, "DOP")}</p>
              {preview.by_type?.length ? (
                <div className="space-y-1 rounded-md border bg-muted/30 p-3">
                  <h4 className="text-sm font-semibold">Por tipo de comprobante</h4>
                  <ul className="space-y-0.5 text-xs">
                    {preview.by_type.map((entry) => (
                      <li key={entry.type}><span className="font-mono font-semibold">{entry.type}</span> · {entry.count} {entry.count === 1 ? "comprobante" : "comprobantes"} · {fmtMoney(entry.totalAmount, "DOP")} · ITBIS {fmtMoney(entry.itbis, "DOP")}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <DgiiNcfSequences sequences={preview.sequences} showGaps ecfExcluded={false} gapsNote="Un número que falta puede ser un comprobante anulado (va en el 608), de otro mes o no emitido: confírmalo antes de presentar." />
              <p className="break-all text-xs text-muted-foreground">Formato {preview.format_version} · Período {preview.period} · SHA-256 {preview.sha256}</p>
              {preview.excluded?.length ? (
                <div role="alert" className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  <p className="font-medium">{preview.excluded.length} {preview.excluded.length === 1 ? "factura con errores queda FUERA del archivo" : "facturas con errores quedan FUERA del archivo"}</p>
                  <ul className="list-disc space-y-1 pl-5 text-xs">
                    {preview.excluded.map((item) => <li key={item.document_id}><span className="font-mono">{item.ncf}</span>: {item.issues.join(" ")}</li>)}
                  </ul>
                  <p className="text-xs text-muted-foreground">No se declaran en este 606. Corrígelas y vuelve a generar, o decláralas aparte. La exclusión queda en la auditoría.</p>
                  <Button size="sm" variant="outline" onClick={() => preview606()} disabled={previewing}>Volver a incluirlas</Button>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <h3 className="font-semibold">No se puede generar el TXT todavía</h3>
              {preview.failures?.length ? (
                <>
                  <p className="text-sm text-muted-foreground">Corrige las facturas con errores. Si necesitas avanzar con el resto, márcalas para dejarlas fuera de este archivo.</p>
                  <ul className="space-y-2">
                    {preview.failures.map((failure) => (
                      <li key={failure.document_id} className="rounded-md border border-destructive/30 p-3">
                        <label className="flex cursor-pointer items-start gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={selectedIds.includes(failure.document_id)}
                            onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, failure.document_id] : current.filter((id) => id !== failure.document_id))}
                          />
                          <span>
                            <span className="font-mono">{failure.ncf}</span> · dejar fuera del archivo
                            <ul className="mt-1 list-disc space-y-1 pl-5 text-destructive">{failure.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <Button size="sm" variant="outline" onClick={() => preview606([...new Set([...excludedIds, ...selectedIds])])} disabled={previewing || !selectedIds.length}>
                    {selectedIds.length ? `Dejar fuera ${selectedIds.length} y recalcular` : "Marca las facturas que quieres dejar fuera"}
                  </Button>
                </>
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{(preview.issues ?? [preview.error ?? "Revisa los datos del período."]).map((issue) => <li key={issue}>{issue}</li>)}</ul>
              )}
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
              {report.receipt_file_path ? <Link className="text-xs underline-offset-4 hover:underline" href={`/api/ncf/606/reports/${report.id}?kind=receipt`}>Descargar constancia</Link> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" variant="outline"><Link href={`/api/ncf/606/reports/${report.id}`}>Descargar TXT</Link></Button>
              <FormDialog
                title={`Registrar validación y envío ${report.period}`}
                description="Guarda el resultado del pre-validador y la presentación manual en la OFV."
                action={recordSupplierTax606ReportAction}
                submitLabel="Guardar expediente"
                hiddenInputs={[{ name: "report_id", value: report.id }]}
                encType="multipart/form-data"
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
        )) : <p className="text-sm text-muted-foreground">Todavía no hay TXT generados para este concesionario.</p>}
      </section>
      <section className="space-y-2">
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <Label htmlFor="list-period">Facturas emitidas en</Label>
            <Input id="list-period" name="period" type="month" defaultValue={listPeriod} required />
          </div>
          <Button type="submit" size="sm" variant="outline">Filtrar</Button>
          {listPeriod ? <Button asChild size="sm" variant="ghost"><Link href="/impuestos/606">Ver las más recientes</Link></Button> : null}
        </form>
        {listNotice ? <p className="text-xs text-warning" role="status">{listNotice}</p> : null}
      </section>
      <DataTable
        data={documents}
        columns={columns}
        searchKeys={["ncf", "supplier_name"]}
        searchPlaceholder="Buscar proveedor o NCF…"
        emptyTitle={listPeriod ? "Sin facturas en ese período" : "Sin facturas de proveedor"}
        emptyDescription={listPeriod ? "No hay comprobantes con fecha de emisión en el mes elegido." : "Registra comprobantes recibidos y sus datos fiscales antes de generar el 606."}
        pageSize={10}
      />
    </div>
  );
}
