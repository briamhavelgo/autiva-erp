"use client";

import { useActionState, useState } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { activateAccountingProfileAction, saveAccountingProfileAction, saveYearCloseResultAccountAction } from "./actions";

export interface AccountingProfile {
  id: string;
  version: number;
  status: string;
  legal_name: string;
  document_type: "rnc" | "cedula";
  document_number: string;
  framework_code: string;
  framework_name: string;
  framework_reference: string | null;
  framework_version: string | null;
  base_currency: "DOP";
  presentation_currency: "DOP" | "USD";
  fiscal_year_start_month: number;
  effective_from: string | null;
  approver_name: string | null;
  approver_function: string | null;
  evidence_reference: string | null;
  approved_at: string | null;
  created_at: string | null;
}

const FRAMEWORKS = [
  { code: "niif_pymes", name: "NIIF para Pymes" },
  { code: "niif_completas", name: "NIIF completas" },
  { code: "base_fiscal_local", name: "Base fiscal local" },
  { code: "custom", name: "Otro marco (describir)" }
] as const;

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export function AccountingProfileForm({
  initial,
  active,
  history,
  resultAccountOptions,
  resultAccountId,
  canEdit,
  canApprove,
  canEditYearCloseAccount
}: {
  initial: AccountingProfile | null;
  active: AccountingProfile | null;
  history: AccountingProfile[];
  resultAccountOptions: Array<{ id: string; code: string; name: string }>;
  resultAccountId: string | null;
  canEdit: boolean;
  canApprove: boolean;
  canEditYearCloseAccount: boolean;
}) {
  const [saveState, saveAction, saving] = useActionState(saveAccountingProfileAction, {});
  const [activateState, activateAction, activating] = useActionState(activateAccountingProfileAction, {});
  const [resultAccountState, resultAccountAction, savingResultAccount] = useActionState(saveYearCloseResultAccountAction, {});
  const [selectedResultAccount, setSelectedResultAccount] = useState(resultAccountId ?? "unset");
  const [frameworkCode, setFrameworkCode] = useState(initial?.framework_code ?? "niif_pymes");
  const [frameworkName, setFrameworkName] = useState(initial?.framework_name ?? "NIIF para Pymes");
  const today = new Date().toISOString().slice(0, 10);

  if (!initial) {
    return <p className="text-sm text-muted-foreground">No se encontraron los datos del dealer para iniciar la configuración contable.</p>;
  }

  return (
    <div className="space-y-6">
      {!active ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">Contabilidad bloqueada</p>
          <p className="text-muted-foreground">Este dealer no tiene un perfil contable activo. Completa la configuración y actívala para habilitar asientos y cierres.</p>
        </div>
      ) : (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
          <p className="font-medium">Perfil activo · versión {active.version}</p>
          <p className="text-muted-foreground">{active.framework_name} · {active.base_currency} → {active.presentation_currency} · vigente desde {active.effective_from ? fmtDate(active.effective_from) : "—"}</p>
        </div>
      )}

      <Card>
        <CardHeader><CardTitle>Entidad y marco contable</CardTitle></CardHeader>
        <CardContent>
          <form key={initial.id || "new-profile"} action={saveAction} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="accounting-legal-name">Razón social contable</Label>
              <Input id="accounting-legal-name" name="legal_name" defaultValue={initial.legal_name} required minLength={2} maxLength={200} />
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-3">
              <div className="space-y-2">
                <Label htmlFor="accounting-document-type">Documento</Label>
                <Select name="document_type" defaultValue={initial.document_type}>
                  <SelectTrigger id="accounting-document-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rnc">RNC</SelectItem>
                    <SelectItem value="cedula">Cédula</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-document-number">Número</Label>
                <Input id="accounting-document-number" name="document_number" defaultValue={initial.document_number} required inputMode="numeric" placeholder="131000001" />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="accounting-framework">Marco contable</Label>
              <Select
                name="framework_code"
                value={frameworkCode}
                onValueChange={(value) => {
                  setFrameworkCode(value);
                  const match = FRAMEWORKS.find((framework) => framework.code === value);
                  if (match && value !== "custom") setFrameworkName(match.name);
                }}
              >
                <SelectTrigger id="accounting-framework"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FRAMEWORKS.map((framework) => <SelectItem key={framework.code} value={framework.code}>{framework.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="accounting-framework-name">Nombre del marco</Label>
              <Input id="accounting-framework-name" name="framework_name" value={frameworkName} onChange={(event) => setFrameworkName(event.target.value)} required minLength={2} maxLength={120} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="accounting-framework-reference">Referencia / emisor</Label>
              <Input id="accounting-framework-reference" name="framework_reference" defaultValue={initial.framework_reference ?? ""} maxLength={200} placeholder="IASB, DGII, marco interno…" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="accounting-framework-version">Versión del marco</Label>
              <Input id="accounting-framework-version" name="framework_version" defaultValue={initial.framework_version ?? ""} maxLength={60} placeholder="2026" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="accounting-base-currency">Moneda base</Label>
                <Select name="base_currency" defaultValue="DOP">
                  <SelectTrigger id="accounting-base-currency"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="DOP">DOP</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-presentation-currency">Presentación</Label>
                <Select name="presentation_currency" defaultValue={initial.presentation_currency}>
                  <SelectTrigger id="accounting-presentation-currency"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="accounting-start-month">Inicio del ejercicio</Label>
              <Select name="fiscal_year_start_month" defaultValue={String(initial.fiscal_year_start_month)}>
                <SelectTrigger id="accounting-start-month"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((month, index) => <SelectItem key={month} value={String(index + 1)}>{month}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2">
              {canEdit ? <Button type="submit" size="sm" disabled={saving}>{saving ? "Guardando..." : "Guardar borrador"}</Button> : <p className="text-sm text-muted-foreground">Solo owner o admin pueden editar la configuración contable.</p>}
              {saveState.error ? <p className="mt-2 text-sm text-destructive">{saveState.error}</p> : null}
              {saveState.success ? <p className="mt-2 text-sm text-muted-foreground">{saveState.success}</p> : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {initial.id && initial.status === "draft" && canApprove ? (
        <Card>
          <CardHeader><CardTitle>Aprobar y activar</CardTitle></CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">Registra quién aprueba la configuración y su evidencia. Al activarla, la versión activa anterior queda retirada.</p>
            <form action={activateAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="profile_id" value={initial.id} />
              <div className="space-y-2">
                <Label htmlFor="accounting-approver-name">Aprobador</Label>
                <Input id="accounting-approver-name" name="approver_name" required minLength={2} maxLength={160} placeholder="Nombre del contador o responsable" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-approver-function">Función / entidad</Label>
                <Input id="accounting-approver-function" name="approver_function" required minLength={2} maxLength={120} placeholder="Contador independiente, Financiera…" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-evidence">Evidencia de aprobación</Label>
                <Input id="accounting-evidence" name="evidence_reference" required minLength={3} maxLength={500} placeholder="Documento, correo o registro autorizado" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-effective-from">Vigente desde</Label>
                <Input id="accounting-effective-from" name="effective_from" type="date" defaultValue={today} required />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" disabled={activating}>{activating ? "Activando..." : "Aprobar y activar"}</Button>
                {activateState.error ? <p className="mt-2 text-sm text-destructive">{activateState.error}</p> : null}
                {activateState.success ? <p className="mt-2 text-sm text-muted-foreground">{activateState.success}</p> : null}
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Cuenta operativa para el cierre anual</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">El cierre anual usa esta selección guardada; si no hay una cuenta configurada, no se podrá ejecutar.</p>
          <form action={resultAccountAction} className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 space-y-2">
              <Label htmlFor="year-close-result-account">Cuenta de resultado acumulado</Label>
              <Select name="account_id" value={selectedResultAccount} onValueChange={setSelectedResultAccount}>
                <SelectTrigger id="year-close-result-account"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unset">Sin seleccionar</SelectItem>
                  {resultAccountOptions.map((account) => (
                    <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {canEditYearCloseAccount
              ? <Button type="submit" size="sm" disabled={savingResultAccount}>{savingResultAccount ? "Guardando..." : "Guardar cuenta"}</Button>
              : <p className="text-sm text-muted-foreground">Tu rol solo permite consultar la cuenta configurada.</p>}
            {resultAccountState.error ? <p className="text-sm text-destructive">{resultAccountState.error}</p> : null}
            {resultAccountState.success ? <p className="text-sm text-muted-foreground">{resultAccountState.success}</p> : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Historial de versiones</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {history.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Versión</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Marco</TableHead>
                  <TableHead>Vigencia</TableHead>
                  <TableHead>Aprobador</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((profile) => (
                  <TableRow key={profile.id}>
                    <TableCell>{profile.version}</TableCell>
                    <TableCell><Badge variant={profile.status === "active" ? "success" : profile.status === "draft" ? "outline" : "secondary"}>{profile.status === "active" ? "Activa" : profile.status === "draft" ? "Borrador" : "Retirada"}</Badge></TableCell>
                    <TableCell>{profile.framework_name}</TableCell>
                    <TableCell>{profile.effective_from ? fmtDate(profile.effective_from) : "—"}</TableCell>
                    <TableCell>{profile.approver_name ? `${profile.approver_name} · ${profile.approver_function ?? ""}` : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <p className="text-sm text-muted-foreground">Aún no hay versiones configuradas.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
