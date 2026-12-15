"use client";

import { useEffect, useRef, useState } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { yearCloseAccountLabel } from "@/lib/accounting-year-close-options";
import { fmtDate, fmtMoney } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { AccountingCloseRequirementsPanel } from "./close-requirements-panel";
import type { AccountingPeriodClosePreview } from "@/lib/accounting-close-requirements";
import {
  closeAccountingPeriodAction,
  closeAccountingYearAction,
  createAccountingPeriodAction,
  createCostCenterAction,
  generateFiscalYearPeriodsAction,
  previewAccountingPeriodCloseAction,
  previewAccountingYearCloseAction,
  reopenAccountingPeriodAction,
  toggleCostCenterAction,
  type YearClosePreview
} from "../actions";

async function previewPeriodAction(previousState: Parameters<typeof previewAccountingPeriodCloseAction>[0], formData: FormData) {
  const uiRequestId = Number(formData.get("ui_request_id"));
  const result = await previewAccountingPeriodCloseAction(previousState, formData);
  return { ...result, uiRequestId };
}

async function closePeriodAction(previousState: Parameters<typeof closeAccountingPeriodAction>[0], formData: FormData) {
  const uiRequestId = Number(formData.get("ui_request_id"));
  const result = await closeAccountingPeriodAction(previousState, formData);
  return { ...result, uiRequestId };
}

interface PeriodRowItem {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  status: string;
  is_adjustment: boolean;
  closed_at: string | null;
  close_reason: string | null;
  reopen_reason: string | null;
  scheduled_open_on: string | null;
  scheduled_close_on: string | null;
}

interface EquityAccountOption {
  id: string;
  code: string;
  name: string;
}

interface CostCenterItem {
  id: string;
  name: string;
  budget: number | null;
  currency: string;
  is_active: boolean;
}

export function PeriodsClient({
  periods,
  configuredResultAccount,
  resultAccountOptions,
  costCenters,
  fiscalYearStartMonth,
  baseCurrency,
  canEdit
}: {
  periods: PeriodRowItem[];
  configuredResultAccount: EquityAccountOption | null;
  resultAccountOptions: EquityAccountOption[];
  costCenters: CostCenterItem[];
  fiscalYearStartMonth: number;
  baseCurrency: string;
  canEdit: boolean;
}) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedPeriodId, setSelectedPeriodId] = useState(periods.find((period) => period.status === "open")?.id ?? "");

  const generateForm = useToastAction(generateFiscalYearPeriodsAction);
  const createPeriodForm = useToastAction(createAccountingPeriodAction);
  const closePeriodForm = useToastAction(closePeriodAction);
  const previewPeriodForm = useToastAction(previewPeriodAction);
  const reopenPeriodForm = useToastAction(reopenAccountingPeriodAction);
  async function previewCloseAction(previousState: Parameters<typeof previewAccountingYearCloseAction>[0], formData: FormData) {
    const result = await previewAccountingYearCloseAction(previousState, formData);
    return { ...result, uiRequestId: Number(formData.get("ui_request_id")) };
  }
  const previewCloseForm = useToastAction(previewCloseAction);
  const executeCloseForm = useToastAction(closeAccountingYearAction);
  const createCostCenterForm = useToastAction(createCostCenterAction);
  const toggleCostCenterForm = useToastAction(toggleCostCenterAction);

  const previewRequestId = useRef(0);
  const executionPreviewRequestId = useRef(0);
  const monthlyPreviewRequestId = useRef(0);

  useEffect(() => {
    if (periods.some((period) => period.id === selectedPeriodId && period.status === "open")) return;
    const nextPeriodId = periods.find((period) => period.status === "open")?.id ?? "";
    if (nextPeriodId !== selectedPeriodId) {
      monthlyPreviewRequestId.current += 1;
      setSelectedPeriodId(nextPeriodId);
    }
  }, [periods, selectedPeriodId]);

  const submitPreview = (formData: FormData) => {
    previewRequestId.current += 1;
    formData.set("ui_request_id", String(previewRequestId.current));
    previewCloseForm.submit(formData);
  };
  const submitClose = (formData: FormData) => {
    executionPreviewRequestId.current = previewRequestId.current;
    executeCloseForm.submit(formData);
  };
  const submitMonthlyPreview = (formData: FormData) => {
    if (closePeriodForm.pending) return;
    monthlyPreviewRequestId.current += 1;
    formData.set("ui_request_id", String(monthlyPreviewRequestId.current));
    previewPeriodForm.submit(formData);
  };
  const submitMonthlyClose = (formData: FormData) => {
    if (closePeriodForm.pending) return;
    monthlyPreviewRequestId.current += 1;
    formData.set("ui_request_id", String(monthlyPreviewRequestId.current));
    closePeriodForm.submit(formData);
  };

  const previewResponse = previewCloseForm.state as { preview?: YearClosePreview; uiRequestId?: number };
  const previewIsFreshAfterExecution = previewResponse.uiRequestId !== undefined
    && previewResponse.uiRequestId > executionPreviewRequestId.current
    && previewResponse.uiRequestId === previewRequestId.current
    && Boolean(previewCloseForm.state?.success && previewResponse.preview);
  const previewCanFollowExecution = (!executeCloseForm.state?.success && !executeCloseForm.state?.error)
    || previewIsFreshAfterExecution;
  const preview = previewCanFollowExecution && previewCloseForm.state?.success
    ? (previewResponse.preview ?? null)
    : null;
  const previewMatchesSelectedYear = preview !== null && String(preview.fiscal_year) === selectedYear;
  const executionError = previewIsFreshAfterExecution ? null : executeCloseForm.state?.error;
  const resultAccountLabel = preview
    ? `Cuenta de la vista previa: ${yearCloseAccountLabel(resultAccountOptions, preview.result_account_id) ?? "sin cuenta válida"}`
    : `Cuenta configurada: ${configuredResultAccount ? `${configuredResultAccount.code} · ${configuredResultAccount.name}` : "sin cuenta válida; configura una en Contabilidad → Configuración"}`;
  const selectedPeriod = periods.find((period) => period.id === selectedPeriodId && period.status === "open");
  const monthlyPreviewResult = previewPeriodForm.state as {
    preview?: AccountingPeriodClosePreview;
    error?: string;
    success?: string;
    uiRequestId?: number;
  };
  const monthlyCloseResult = closePeriodForm.state as { error?: string; uiRequestId?: number };
  const monthlyPreview = monthlyPreviewResult.uiRequestId === monthlyPreviewRequestId.current
    && monthlyPreviewResult.success
    && selectedPeriod
    && monthlyPreviewResult.preview?.period_id === selectedPeriodId
    ? monthlyPreviewResult.preview
    : null;
  const monthlyCanClose = Boolean(monthlyPreview?.can_close)
    && !monthlyPreview?.requirements.some((requirement) => requirement.status === "blocking");

  return (
    <div className="space-y-6">
      {canEdit ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Generar año fiscal (12 períodos)</CardTitle>
              <p className="text-xs text-muted-foreground">Mes de inicio configurado: mes {fiscalYearStartMonth}.</p>
            </CardHeader>
            <CardContent>
              <form action={generateForm.submit} className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gen-fiscal-year">Año fiscal</Label>
                  <Input id="gen-fiscal-year" name="fiscal_year" type="number" min={2000} max={2099} defaultValue={currentYear} required />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" name="include_adjustment" value="true" />
                  <span>Incluir período de ajuste</span>
                </label>
                <Button type="submit" size="sm" disabled={generateForm.pending}>Generar períodos</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Crear período manual</CardTitle></CardHeader>
            <CardContent>
              <form action={createPeriodForm.submit} className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="manual-period-name">Nombre</Label>
                  <Input id="manual-period-name" name="name" placeholder="Ajuste 2026" required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual-period-start">Inicio</Label>
                  <Input id="manual-period-start" name="starts_on" type="date" required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="manual-period-end">Fin</Label>
                  <Input id="manual-period-end" name="ends_on" type="date" required />
                </div>
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input type="checkbox" name="is_adjustment" value="true" />
                  <span>Es período de ajuste</span>
                </label>
                <Button type="submit" size="sm" disabled={createPeriodForm.pending}>Crear</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Listado de períodos ({periods.length})</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {periods.length === 0 ? (
            <p className="text-muted-foreground">No hay períodos contables registrados.</p>
          ) : (
            <ul className="space-y-2">
              {periods.map((period) => (
                <li key={period.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{period.name}</span>
                      <span className="text-muted-foreground">{fmtDate(period.starts_on)} – {fmtDate(period.ends_on)}</span>
                      {period.is_adjustment ? <Badge variant="outline">Ajuste</Badge> : null}
                      <Badge variant={period.status === "open" ? "default" : "secondary"}>
                        {period.status === "open" ? "Abierto" : "Cerrado"}
                      </Badge>
                    </div>
                    {canEdit ? (
                      period.status === "open" ? (
                        null
                      ) : (
                        <form action={reopenPeriodForm.submit} className="flex items-center gap-2">
                          <input type="hidden" name="period_id" value={period.id} />
                          <Input name="reason" placeholder="Motivo de reapertura" required className="h-8 w-44" />
                          <Button type="submit" size="sm" variant="outline" disabled={reopenPeriodForm.pending}>Reabrir</Button>
                        </form>
                      )
                    ) : null}
                  </div>
                  {period.close_reason || period.reopen_reason ? (
                    <p className="text-xs text-muted-foreground">
                      {period.close_reason ? `Cierre: ${period.close_reason}` : ""}
                      {period.close_reason && period.reopen_reason ? " · " : ""}
                      {period.reopen_reason ? `Reapertura: ${period.reopen_reason}` : ""}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle id="monthly-close">Cierre mensual</CardTitle>
          <p className="text-xs text-muted-foreground">Consulta los requisitos del período antes de solicitar el cierre.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit ? (
            <>
              <form action={submitMonthlyPreview} className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="monthly-close-period">Período abierto</Label>
                  <select
                    id="monthly-close-period"
                    name="period_id"
                    value={selectedPeriodId}
                    onChange={(event) => {
                      if (closePeriodForm.pending) return;
                      monthlyPreviewRequestId.current += 1;
                      setSelectedPeriodId(event.target.value);
                    }}
                    disabled={closePeriodForm.pending}
                    required
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    {periods.filter((period) => period.status === "open").map((period) => (
                      <option key={period.id} value={period.id}>{period.name} · {period.starts_on} – {period.ends_on}</option>
                    ))}
                  </select>
                </div>
                <Button type="submit" size="sm" variant="outline" disabled={previewPeriodForm.pending || closePeriodForm.pending || !selectedPeriodId}>Vista previa mensual</Button>
              </form>
              {monthlyPreview ? (
                <div className="space-y-3 rounded-lg border p-4 text-sm">
                  <p>{monthlyPreview.period_name} ({fmtDate(monthlyPreview.starts_on)} – {fmtDate(monthlyPreview.ends_on)})</p>
                  <Badge variant={monthlyCanClose ? "default" : "destructive"}>{monthlyCanClose ? "Listo para cerrar" : "Con bloqueos"}</Badge>
                  <AccountingCloseRequirementsPanel requirements={monthlyPreview.requirements} />
                  {monthlyCanClose && selectedPeriod ? (
                    <form action={submitMonthlyClose} className="flex items-center gap-2 border-t pt-3">
                      <input type="hidden" name="period_id" value={selectedPeriod.id} />
                      <Label htmlFor="monthly-close-reason">Motivo de cierre</Label>
                      <Input id="monthly-close-reason" name="reason" placeholder="Cierre mensual" required className="h-8 w-44" />
                      <Button type="submit" size="sm" variant="outline" disabled={closePeriodForm.pending}>Cerrar período</Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
              {monthlyPreviewResult.uiRequestId === monthlyPreviewRequestId.current && monthlyPreviewResult.error
                ? <p role="alert" className="text-sm text-destructive">{monthlyPreviewResult.error}</p>
                : null}
              {monthlyCloseResult.uiRequestId === monthlyPreviewRequestId.current && monthlyCloseResult.error
                ? <p role="alert" className="text-sm text-destructive">
                    {monthlyCloseResult.error} Genera una nueva vista previa para volver a intentar.
                  </p>
                : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Tu rol solo permite consultar los períodos; el cierre mensual lo ejecuta finanzas.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cierre anual en moneda base ({baseCurrency})</CardTitle>
          <p className="text-xs text-muted-foreground">Previsualiza el asiento de cierre de ingresos, costos y gastos hacia patrimonio antes de contabilizarlo.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit ? (
            <form action={submitPreview} className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="close-year">Año fiscal</Label>
                <Input id="close-year" name="fiscal_year" type="number" min={2000} max={2099} value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)} required />
              </div>
              <p className="text-sm text-muted-foreground">
                {resultAccountLabel}
              </p>
              <Button type="submit" size="sm" variant="outline" disabled={previewCloseForm.pending}>Vista previa</Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Tu rol solo permite consultar los períodos; el cierre anual lo ejecuta finanzas.</p>
          )}

          {preview ? (
            <div className="space-y-3 rounded-lg border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Ejercicio {preview.fiscal_year} ({fmtDate(preview.starts_on)} – {fmtDate(preview.ends_on)})</span>
                <Badge variant={preview.can_close ? "default" : "destructive"}>{preview.can_close ? "Listo para cerrar" : "Con bloqueos"}</Badge>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <p>Ingresos: <b>{fmtMoney(preview.total_income, baseCurrency)}</b></p>
                <p>Costos y gastos: <b>{fmtMoney(preview.total_expense, baseCurrency)}</b></p>
                <p>Resultado neto: <b>{fmtMoney(preview.net_income, baseCurrency)}</b></p>
              </div>
              {preview.blocking_reasons.length > 0 ? (
                <ul className="list-disc pl-5 text-xs text-destructive">
                  {preview.blocking_reasons.map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              ) : null}
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-1.5">Cuenta</th><th className="p-1.5">Detalle</th><th className="p-1.5 text-right">Débito</th><th className="p-1.5 text-right">Crédito</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview.lines ?? []).map((line, index) => (
                    <tr key={`${line.account_id}-${index}`} className="border-b">
                      <td className="p-1.5">{line.code} · {line.name}</td>
                      <td className="p-1.5">{line.memo}</td>
                      <td className="p-1.5 text-right">{line.debit > 0 ? fmtMoney(line.debit, baseCurrency) : ""}</td>
                      <td className="p-1.5 text-right">{line.credit > 0 ? fmtMoney(line.credit, baseCurrency) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.can_close && !previewMatchesSelectedYear ? (
                <p className="border-t pt-3 text-xs text-destructive">Genera una nueva vista previa antes de continuar: el año o la cuenta configurada cambiaron.</p>
              ) : null}
              {canEdit && preview.can_close && previewMatchesSelectedYear && preview.result_account_id ? (
                <form action={submitClose} className="flex flex-wrap items-end gap-3 border-t pt-3">
                  <input type="hidden" name="fiscal_year" value={preview.fiscal_year} />
                  <input type="hidden" name="expected_result_account_id" value={preview.result_account_id} />
                  <div className="min-w-64 space-y-1">
                    <Label htmlFor="year-close-reason">Motivo del cierre anual</Label>
                    <Input id="year-close-reason" name="reason" placeholder="Cierre definitivo del ejercicio" required />
                  </div>
                  <label className="flex items-center gap-2 pb-2 text-xs">
                    <input type="checkbox" name="close_open_periods" value="true" />
                    <span>Cerrar también períodos abiertos ({preview.open_periods_count})</span>
                  </label>
                  <Button type="submit" size="sm" disabled={executeCloseForm.pending}>Ejecutar cierre anual</Button>
                </form>
              ) : null}
            </div>
          ) : null}
          {executionError ? (
            <p role="alert" className="text-sm text-destructive">
              {executionError} Genera una nueva vista previa para volver a intentarlo.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Centros de costo ({costCenters.length})</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          {canEdit ? (
            <form action={createCostCenterForm.submit} className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="cc-name">Nombre</Label>
                <Input id="cc-name" name="name" placeholder="Ventas / Taller" required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-budget">Presupuesto (opcional)</Label>
                <Input id="cc-budget" name="budget" type="number" min="0" step="0.01" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-currency">Moneda</Label>
                <Select name="currency" defaultValue={baseCurrency}>
                  <SelectTrigger id="cc-currency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DOP">DOP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" size="sm" disabled={createCostCenterForm.pending}>Crear centro de costo</Button>
            </form>
          ) : null}
          <ul className="grid gap-2 sm:grid-cols-2">
            {costCenters.map((cc) => (
              <li key={cc.id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                <span>
                  {cc.name}
                  {cc.budget !== null ? ` · ${fmtMoney(cc.budget, cc.currency)}` : ""}
                  {cc.is_active ? "" : " · inactivo"}
                </span>
                {canEdit ? (
                  <form action={toggleCostCenterForm.submit}>
                    <input type="hidden" name="cost_center_id" value={cc.id} />
                    <input type="hidden" name="is_active" value={String(!cc.is_active)} />
                    <Button type="submit" size="sm" variant="outline" disabled={toggleCostCenterForm.pending}>
                      {cc.is_active ? "Desactivar" : "Activar"}
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
