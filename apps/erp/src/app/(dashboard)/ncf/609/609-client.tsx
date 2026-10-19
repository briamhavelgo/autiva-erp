"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button, Input, Label } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DgiiReportPanel, type DgiiReportRow } from "@/components/dgii-report-panel";
import { FormDialog } from "@/components/form-dialog";
import { COUNTRIES, DETAILS_BY_TYPE, SERVICE_DETAILS, SERVICE_TYPES, countryName } from "@/lib/dgii-609-catalog";
import { canMutateForeignServicePayment, type ForeignPaymentPrefill } from "@/lib/foreign-payments-609";
import { dateKeyInSantoDomingo } from "@/lib/tax-date";
import { fmtDate, fmtMoney } from "@/lib/format";
import {
  createForeignServicePaymentAction,
  deleteForeignServicePaymentAction,
  issueB17FromForeignPaymentAction,
  saveB17SequenceAction,
  updateForeignServicePaymentAction
} from "./actions";
import { recordDgiiReportStatusAction } from "../dgii-report-actions";

export interface ForeignPaymentRow {
  id: string;
  beneficiary_name: string;
  beneficiary_type: number;
  beneficiary_id: string;
  country_code: string;
  service_type: number;
  service_detail: number;
  related_party: boolean;
  document_number: string;
  document_date: string;
  currency: "DOP" | "USD";
  exchange_rate: number;
  amount: number;
  renta_presunta: number;
  isr_retention_type: number | null;
  isr_retained: number;
  isr_retained_at: string | null;
  payment_id: string | null;
  b17_issued: boolean;
  notes: string | null;
}

export type B17SequenceView = {
  readonly range_start: number;
  readonly range_end: number;
  readonly current: number;
  readonly valid_until: string;
  readonly approval_reference: string;
  readonly evidence_file_path: string | null;
  readonly enabled: boolean;
};

function PaymentFields({ payment }: { payment?: Partial<ForeignPaymentRow> }) {
  const [serviceType, setServiceType] = useState(String(payment?.service_type ?? 1));
  const details = DETAILS_BY_TYPE[Number(serviceType)] ?? [];

  return (
    <div className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1">
      <div className="grid gap-2"><Label htmlFor="fp-name">Nombre o razón social *</Label><Input id="fp-name" name="beneficiary_name" maxLength={115} defaultValue={payment?.beneficiary_name ?? ""} required /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="fp-type">Tipo ID tributaria *</Label>
          <select id="fp-type" name="beneficiary_type" defaultValue={String(payment?.beneficiary_type ?? 2)} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="2">Persona jurídica</option>
            <option value="1">Persona física</option>
          </select>
        </div>
        <div className="grid gap-2"><Label htmlFor="fp-id">ID tributaria (NIT o pasaporte) *</Label><Input id="fp-id" name="beneficiary_id" maxLength={20} defaultValue={payment?.beneficiary_id ?? ""} required /></div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="fp-country">País de destino *</Label>
        <select id="fp-country" name="country_code" defaultValue={payment?.country_code ?? ""} className="h-9 rounded-md border bg-background px-3 text-sm" required>
          <option value="" disabled>Selecciona el país…</option>
          {COUNTRIES.map(([code, name]) => <option key={code + name} value={code}>{name} ({code})</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="fp-service">Tipo de servicio *</Label>
          <select id="fp-service" name="service_type" value={serviceType} onChange={(event) => setServiceType(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm">
            {Object.entries(SERVICE_TYPES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="fp-detail">Detalle del servicio *</Label>
          <select key={serviceType} id="fp-detail" name="service_detail" defaultValue={payment && Number(serviceType) === payment.service_type ? String(payment.service_detail) : String(details[0] ?? "")} className="h-9 rounded-md border bg-background px-3 text-sm">
            {details.map((code) => <option key={code} value={code}>{SERVICE_DETAILS[code]}</option>)}
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="related_party" defaultChecked={payment?.related_party ?? false} /> Parte relacionada</label>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2"><Label htmlFor="fp-doc">Número de documento *</Label><Input id="fp-doc" name="document_number" maxLength={30} defaultValue={payment?.document_number ?? ""} required /></div>
        <div className="grid gap-2"><Label htmlFor="fp-date">Fecha del documento *</Label><Input id="fp-date" name="document_date" type="date" defaultValue={payment?.document_date ?? ""} required /></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="fp-currency">Moneda *</Label>
          <select id="fp-currency" name="currency" defaultValue={payment?.currency ?? "DOP"} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="DOP">DOP</option>
            <option value="USD">USD</option>
          </select>
        </div>
        <div className="grid gap-2"><Label htmlFor="fp-rate">Tasa de cambio *</Label><Input id="fp-rate" name="exchange_rate" type="number" step="0.000001" min="0.000001" defaultValue={payment?.exchange_rate ?? 1} required /></div>
        <div className="grid gap-2"><Label htmlFor="fp-amount">Monto facturado *</Label><Input id="fp-amount" name="amount" type="number" step="0.01" min="0.01" defaultValue={payment?.amount ?? ""} required /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-2"><Label htmlFor="fp-renta">Renta presunta</Label><Input id="fp-renta" name="renta_presunta" type="number" step="0.01" min="0" defaultValue={payment?.renta_presunta ?? 0} /></div>
        <div className="grid gap-2">
          <Label htmlFor="fp-isr-type">Tipo retención ISR</Label>
          <select id="fp-isr-type" name="isr_retention_type" defaultValue={payment?.isr_retention_type ?? ""} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="">Sin retención</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((type) => <option key={type} value={type}>Tipo {type}</option>)}
          </select>
        </div>
        <div className="grid gap-2"><Label htmlFor="fp-isr">ISR retenido</Label><Input id="fp-isr" name="isr_retained" type="number" step="0.01" min="0" defaultValue={payment?.isr_retained ?? 0} /></div>
        <div className="grid gap-2"><Label htmlFor="fp-isr-date">Fecha retención ISR</Label><Input id="fp-isr-date" name="isr_retained_at" type="date" defaultValue={payment?.isr_retained_at ?? ""} /></div>
      </div>
      <div className="grid gap-2"><Label htmlFor="fp-notes">Notas</Label><Input id="fp-notes" name="notes" maxLength={500} defaultValue={payment?.notes ?? ""} /></div>
    </div>
  );
}

export function Payments609Client({ reports, payments, prefill = null, b17Sequence, canManageB17 }: { reports: DgiiReportRow[]; payments: ForeignPaymentRow[]; prefill?: ForeignPaymentPrefill | null; b17Sequence: B17SequenceView | null; canManageB17: boolean }) {
  const today = dateKeyInSantoDomingo(new Date());
  const b17SequenceReady = Boolean(b17Sequence?.enabled && b17Sequence.valid_until >= today && b17Sequence.current < b17Sequence.range_end);
  const prefillDefaults: Partial<ForeignPaymentRow> | undefined = prefill
    ? {
        beneficiary_name: prefill.beneficiaryName,
        beneficiary_id: prefill.beneficiaryId,
        country_code: prefill.countryCode,
        document_number: prefill.documentNumber,
        document_date: prefill.documentDate,
        currency: prefill.currency,
        amount: prefill.amount,
        isr_retained_at: prefill.isrRetainedAt,
        notes: prefill.notes
      }
    : undefined;

  const columns: Column<ForeignPaymentRow>[] = [
    { key: "document_date", header: "Documento", cell: (row) => <span className="whitespace-nowrap text-xs">{fmtDate(row.document_date)} · {row.document_number}</span>, sortValue: (row) => row.document_date },
    {
      key: "beneficiary",
      header: "Beneficiario",
      cell: (row) => (
        <div className="text-sm">
          <p className="font-medium">{row.beneficiary_name}</p>
          <p className="text-xs text-muted-foreground">{row.beneficiary_type === 2 ? "Persona jurídica" : "Persona física"} · {row.beneficiary_id}</p>
        </div>
      ),
      sortValue: (row) => row.beneficiary_name
    },
    { key: "country", header: "País", cell: (row) => <span className="text-sm">{countryName(row.country_code)}</span>, sortValue: (row) => countryName(row.country_code) },
    {
      key: "service",
      header: "Servicio",
      cell: (row) => (
        <div className="text-xs">
          <p>{SERVICE_TYPES[row.service_type]}</p>
          <p className="text-muted-foreground">{SERVICE_DETAILS[row.service_detail]}</p>
        </div>
      ),
      sortValue: (row) => row.service_type * 100 + row.service_detail
    },
    { key: "amount", header: "Monto", cell: (row) => <span className="whitespace-nowrap text-sm">{fmtMoney(row.amount, row.currency)}</span>, sortValue: (row) => row.amount, className: "text-right" },
    { key: "isr", header: "ISR retenido", cell: (row) => <span className="whitespace-nowrap text-sm">{fmtMoney(row.isr_retained, "DOP")}</span>, sortValue: (row) => row.isr_retained, className: "text-right" },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <div className="flex items-center justify-end gap-2">
          {canMutateForeignServicePayment(row.b17_issued) ? (
            <FormDialog
              key={row.id}
              title="Editar pago al exterior"
              description="Actualiza los datos fiscales del pago; el período del 609 se recalcula solo."
              action={updateForeignServicePaymentAction}
              submitLabel="Guardar pago"
              hiddenInputs={[{ name: "payment_id", value: row.id }]}
              trigger={<Button size="sm" variant="outline">Editar</Button>}
            >
              <PaymentFields payment={row} />
            </FormDialog>
          ) : (
            <span className="text-xs text-muted-foreground">Expediente 609 bloqueado por B17</span>
          )}
          {row.payment_id && !row.b17_issued ? (
            b17SequenceReady ? (
              <ConfirmDialog
                title="Emitir comprobante B17"
                description="Asignará el siguiente número del rango B17 aprobado y creará el comprobante de compra para el 606. La operación es atómica e idempotente."
                confirmLabel="Emitir B17"
                action={async (formData) => {
                  const result = await issueB17FromForeignPaymentAction({}, formData);
                  if (result?.error) toast.error(result.error);
                  else toast.success(result?.success ?? "B17 emitido");
                }}
                hiddenInputs={[{ name: "finance_payment_id", value: row.payment_id }]}
                trigger={<Button size="sm" variant="outline">Emitir B17</Button>}
              />
            ) : (
              <span className="text-xs text-muted-foreground">Configura un rango B17 aprobado</span>
            )
          ) : row.b17_issued ? (
            <span className="text-xs text-success">B17 emitido</span>
          ) : null}
          {canMutateForeignServicePayment(row.b17_issued) ? (
            <ConfirmDialog
              title="Eliminar pago al exterior"
              description={`${row.beneficiary_name} · ${fmtMoney(row.amount, row.currency)}. Los TXT 609 ya archivados no cambian.`}
              confirmLabel="Eliminar"
              destructive
              action={async (formData) => {
                const result = await deleteForeignServicePaymentAction({}, formData);
                if (result?.error) toast.error(result.error);
                else toast.success(result?.success ?? "Pago eliminado");
              }}
              hiddenInputs={[{ name: "payment_id", value: row.id }]}
              trigger={<Button size="sm" variant="destructive">Eliminar</Button>}
            />
          ) : null}
        </div>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
        <div>
          <h2 className="text-sm font-semibold">Secuencia B17</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {b17Sequence
              ? `${b17Sequence.enabled ? "Habilitada" : "Deshabilitada"} · ${b17Sequence.current || b17Sequence.range_start - 1} de ${b17Sequence.range_end} · vence ${fmtDate(b17Sequence.valid_until)}`
              : "Sin rango aprobado configurado. La emisión B17 permanece deshabilitada."}
          </p>
        </div>
        {canManageB17 ? (
          <FormDialog
            title={b17Sequence ? "Actualizar rango B17" : "Configurar rango B17"}
            description="Usa exclusivamente el rango autorizado por la DGII. El sistema nunca permite retroceder la secuencia."
            action={saveB17SequenceAction}
            submitLabel="Guardar rango"
            encType="multipart/form-data"
            trigger={<Button variant="outline">Configurar B17</Button>}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="b17-start">Inicio autorizado *</Label>
                <Input id="b17-start" name="range_start" type="number" min="1" max="99999999" defaultValue={b17Sequence?.range_start ?? ""} readOnly={Boolean(b17Sequence)} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="b17-end">Final autorizado *</Label>
                <Input id="b17-end" name="range_end" type="number" min={b17Sequence ? Math.max(b17Sequence.range_start, b17Sequence.current) : 1} max="99999999" defaultValue={b17Sequence?.range_end ?? ""} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="b17-valid">Válido hasta *</Label>
                <Input id="b17-valid" name="valid_until" type="date" defaultValue={b17Sequence?.valid_until ?? ""} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="b17-approval">Referencia de aprobación *</Label>
                <Input id="b17-approval" name="approval_reference" maxLength={120} defaultValue={b17Sequence?.approval_reference ?? ""} required />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor="b17-evidence">Autorización DGII en PDF *</Label>
                <Input id="b17-evidence" name="evidence_file" type="file" accept="application/pdf,.pdf" required={!b17Sequence?.evidence_file_path} />
                <p className="text-xs text-muted-foreground">
                  {b17Sequence?.evidence_file_path ? "Hay una autorización archivada. Puedes adjuntar una versión nueva." : "Se requiere evidencia para habilitar la secuencia. PDF de hasta 10 MB; se guarda en almacenamiento privado."}
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input name="enabled" type="checkbox" defaultChecked={b17Sequence?.enabled ?? false} />
              Habilitar emisión con este rango
            </label>
          </FormDialog>
        ) : null}
      </section>
      {prefill ? (
        <FormDialog
          defaultOpen
          title="Registrar el 609 del pago"
          description={`Pago del ${fmtDate(prefill.documentDate)} a ${prefill.beneficiaryName} (${fmtMoney(prefill.amount, prefill.currency)}). Completa el servicio, la renta presunta y el ISR retenido antes de guardar.`}
          action={createForeignServicePaymentAction}
          submitLabel="Registrar pago"
          hiddenInputs={[{ name: "finance_payment_id", value: prefill.financePaymentId }]}
          trigger={<Button>Registrar el 609 del pago</Button>}
        >
          <PaymentFields payment={prefillDefaults} />
        </FormDialog>
      ) : null}
      <DataTable
        data={payments}
        columns={columns}
        searchKeys={["beneficiary_name", "beneficiary_id", "document_number"]}
        searchPlaceholder="Buscar por beneficiario o documento…"
        emptyTitle="Sin pagos al exterior registrados"
        emptyDescription="Registra los pagos por servicios a proveedores no residentes para preparar el formato 609."
        toolbar={
          <FormDialog
            title="Nuevo pago al exterior"
            description="Registra el pago y su retención de ISR según el instructivo oficial del 609."
            action={createForeignServicePaymentAction}
            submitLabel="Registrar pago"
            trigger={<Button>Nuevo pago</Button>}
          >
            <PaymentFields />
          </FormDialog>
        }
      />
      <DgiiReportPanel
        kind="609"
        description="El 609 reporta los pagos por servicios a proveedores no residentes y el ISR retenido (art. 305). El período toma la fecha de retención y, si no hubo retención, la fecha del documento."
        reports={reports}
        action={recordDgiiReportStatusAction}
      />
    </div>
  );
}
