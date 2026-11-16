"use client";

import { useState, type ChangeEvent } from "react";
import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import {
  ACCOUNTING_AUXILIARY_HEADERS,
  ACCOUNTING_OPENING_HEADERS,
  accountingCsvTemplate,
  parseAccountingAuxiliaryCsv,
  parseAccountingOpeningCsv,
  type AccountingImportAccount
} from "@/lib/accounting-imports";
import { importAccountingAuxiliariesAction, importAccountingOpeningAction } from "../actions";

const MAX_FILE_BYTES = 2 * 1024 * 1024;

function TemplateLink({ headers, filename }: { headers: readonly string[]; filename: string }) {
  const csv = accountingCsvTemplate(headers);
  return (
    <a
      className="text-sm underline underline-offset-4"
      href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
      download={filename}
    >
      Descargar plantilla CSV
    </a>
  );
}

function ImportPreview({ errors, rows, title }: { errors: { line: number; message: string }[]; rows: string[]; title: string }) {
  return (
    <section aria-live="polite" className="space-y-2 rounded-lg border p-3 text-sm">
      <h3 className="font-medium">Vista previa: {title}</h3>
      {errors.length > 0 ? (
        <div role="alert" className="text-destructive">
          <p>{errors.length} error(es); el servidor volverá a validar antes de importar.</p>
          <ul className="list-inside list-disc">
            {errors.slice(0, 5).map((issue, index) => <li key={`${issue.line}-${index}`}>Línea {issue.line}: {issue.message}</li>)}
          </ul>
        </div>
      ) : (
        <ul className="list-inside list-disc text-muted-foreground">
          {rows.slice(0, 5).map((row) => <li key={row}>{row}</li>)}
          {rows.length === 0 ? <li>El archivo solo contiene encabezados.</li> : null}
        </ul>
      )}
      {rows.length > 5 ? <p className="text-muted-foreground">… y {rows.length - 5} línea(s) más.</p> : null}
    </section>
  );
}

export function AccountingOpeningImportForm({ accounts }: { accounts: AccountingImportAccount[] }) {
  const [state, submit, pending] = useActionState(importAccountingOpeningAction, {});
  const [preview, setPreview] = useState<ReturnType<typeof parseAccountingOpeningCsv> | null>(null);

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return setPreview(null);
    if (file.size > MAX_FILE_BYTES) {
      return setPreview({ rows: [], errors: [{ line: 1, message: "El archivo supera el máximo de 2 MB." }] });
    }
    setPreview(parseAccountingOpeningCsv(await file.text(), accounts));
  }

  return (
    <Card>
      <CardHeader><CardTitle>Importar apertura</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>Una sola apertura por dealer. Códigos deben existir y ser cuentas activas e imputables. El CSV no sustituye la aprobación del contador.</p>
          <TemplateLink headers={ACCOUNTING_OPENING_HEADERS} filename="plantilla-apertura-contable.csv" />
        </div>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="opening-cut-date">Fecha de corte</Label>
            <Input id="opening-cut-date" name="cut_date" type="date" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="opening-file">Archivo CSV</Label>
            <Input id="opening-file" name="file" type="file" accept=".csv,text/csv" required onChange={previewFile} />
          </div>
          <Button type="submit" disabled={pending || Boolean(preview?.errors.length)}>
            {pending ? "Importando…" : "Importar apertura"}
          </Button>
        </form>
        {preview ? <ImportPreview errors={preview.errors} rows={preview.rows.map((row) => `${accounts.find((account) => account.id === row.account_id)?.code ?? row.account_id} · D ${row.debit} / C ${row.credit} ${row.currency}`)} title={`${preview.rows.length} línea(s) válida(s)`} /> : null}
        {state.error ? <p role="alert" className="whitespace-pre-line text-sm text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="rounded-lg border p-3 text-sm">{state.success}</p> : null}
      </CardContent>
    </Card>
  );
}

export function AccountingAuxiliaryImportForm({
  periods
}: {
  periods: { id: string; name: string; ends_on: string }[];
}) {
  const [state, submit, pending] = useActionState(importAccountingAuxiliariesAction, {});
  const [preview, setPreview] = useState<ReturnType<typeof parseAccountingAuxiliaryCsv> | null>(null);

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return setPreview(null);
    if (file.size > MAX_FILE_BYTES) {
      return setPreview({ rows: [], errors: [{ line: 1, message: "El archivo supera el máximo de 2 MB." }] });
    }
    setPreview(parseAccountingAuxiliaryCsv(await file.text()));
  }

  return (
    <Card>
      <CardHeader><CardTitle>Importar auxiliares al corte</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>El corte usa el último día del período. Incluya referencias de detalle y los cinco roles; para saldos cero use una fila con saldo 0.00. El sistema no ajusta diferencias.</p>
          <TemplateLink headers={ACCOUNTING_AUXILIARY_HEADERS} filename="plantilla-auxiliares-contables.csv" />
          <p>Roles: accounts_receivable, accounts_payable, cash, bank, inventory. Para USD indique tasa histórica.</p>
        </div>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="auxiliary-period">Período abierto</Label>
            <select id="auxiliary-period" name="period_id" required className="h-9 min-w-48 rounded-md border bg-background px-2 text-sm">
              <option value="">Seleccionar período</option>
              {periods.map((period) => <option key={period.id} value={period.id}>{period.name} · corte {period.ends_on}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="auxiliary-file">Archivo CSV</Label>
            <Input id="auxiliary-file" name="file" type="file" accept=".csv,text/csv" required onChange={previewFile} />
          </div>
          <Button type="submit" disabled={pending || Boolean(preview?.errors.length) || periods.length === 0}>
            {pending ? "Importando…" : "Importar auxiliares"}
          </Button>
        </form>
        {periods.length === 0 ? <p className="text-sm text-muted-foreground">Cree un período abierto antes de importar auxiliares.</p> : null}
        {preview ? <ImportPreview errors={preview.errors} rows={preview.rows.map((row) => `${row.role} · ${row.reference} · ${row.amount} ${row.currency}`)} title={`${preview.rows.length} línea(s) válida(s)`} /> : null}
        {state.error ? <p role="alert" className="whitespace-pre-line text-sm text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="rounded-lg border p-3 text-sm">{state.success}</p> : null}
      </CardContent>
    </Card>
  );
}
