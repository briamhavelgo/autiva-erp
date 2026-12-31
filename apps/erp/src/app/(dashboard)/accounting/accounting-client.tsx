"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { NewJournalReasonDialog } from "@/components/new-journal-reason-dialog";
import { QuickCreateLabel } from "@/components/quick-create-label";
import { fmtDate, fmtMoney } from "@/lib/format";
import { mergeCreatedNames } from "@/lib/quick-create";
import { useToastAction } from "@/lib/use-toast-action";
import { useCan } from "@/components/permissions-context";
import { isFinanceMovementSource, isPettyCashSource, pettyCashReversalMessage } from "@/lib/journal-source";
import { EVENT_SOURCE_LABELS, EVENT_TYPE_LABELS, eventSourceLabel, retryFailedEventsLabel } from "@/lib/accounting-recovery";
import { rolesForEventType } from "@/lib/accounting-posting";
import {
  cloneAccountingAccountAction,
  createAccountingAccountAction,
  createAccountingPeriodAction,
  createJournalEntryAction,
  cloneJournalEntryAction,
  deleteJournalEntryAction,
  postJournalEntryAction,
  reopenAccountingPeriodAction,
  retryAccountingEventAction,
  recoverFailedAccountingEventsAction,
  reverseJournalEntryAction,
  saveAccountingPostingRuleAction,
  updateAccountingAccountAction,
  updateJournalEntryAction
} from "./actions";

const ACCOUNT_GROUP_LABELS: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingreso",
  cost: "Costo",
  expense: "Gasto",
  order: "De orden"
};

const CASH_FLOW_LABELS: Record<string, string> = {
  none: "Ninguno",
  cash: "Efectivo / Equivalente",
  operating: "Operativo",
  investing: "Inversión",
  financing: "Financiero"
};

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
  group_key?: string;
  is_active: boolean;
  is_postable: boolean;
  is_current?: boolean | null;
  cash_flow_category?: string;
  parent_id: string | null;
}

export function getAccountParentOptions(account: AccountOption, accounts: AccountOption[]) {
  const accountGroup = account.group_key ?? account.type;
  return accounts.filter((candidate) =>
    candidate.id !== account.id && ((candidate.group_key ?? candidate.type) === accountGroup || candidate.id === account.parent_id)
  );
}

interface EntryLine {
  account_id: string;
  debit: number;
  credit: number;
  currency: string;
  exchange_rate: number | null;
  memo: string | null;
  code: string;
  name: string;
}

interface JournalEntry {
  id: string;
  entry_no: number;
  entry_date: string;
  description: string;
  reason: string | null;
  document_number: string | null;
  created_by_name: string | null;
  status: string;
  reversal_of: string | null;
  source_type?: string | null;
  vehicle_label: string | null;
  invoice_label: string | null;
  customer_label: string | null;
  lines: EntryLine[];
}

interface ReconciliationRow {
  event_scope: string;
  source_type: string;
  source_id: string;
  document_no: string;
  event_date: string;
  currency: string;
  expected_amount: number;
  posted_amount: number;
  outbox_status: string | null;
  last_error: string | null;
  journal_entry_id: string | null;
  entry_no: number | null;
  reconciliation_status: string;
}

interface PostingRule {
  id: string;
  event_type: string;
  role: string;
  side: string;
  account_id: string;
}

interface AccountingEvent {
  id: string;
  event_type: string;
  source_type: string;
  source_id: string;
  status: string;
  attempts: number;
  created_at: string;
}

const EVENT_TYPES = [
  "sale_credit", "sale_cash", "cost_of_sale", "purchase_credit",
  "supplier_payment_withholding", "customer_collection", "consignment_sale", "consignment_settlement_payment",
  "commission_accrued", "commission_paid", "interest_income", "transfer", "credit_note",
  "supplier_advance", "supplier_advance_application", "supplier_credit_note",
  "vehicle_cost_capitalized", "vehicle_cost_expensed", "trade_in_received"
];

const ROLE_LABELS: Record<string, string> = {
  accounts_receivable: "Cuentas por cobrar",
  accounts_payable: "Cuentas por pagar",
  inventory: "Inventario",
  cash: "Caja",
  bank: "Banco",
  sales_revenue: "Ingresos por venta",
  tax_payable: "Impuesto por pagar",
  tax_receivable: "Impuesto adelantado",
  fees_payable: "Tasas y cargos por pagar",
  cost_of_sales: "Costo de venta",
  consignment_payable: "Por pagar a tercero",
  commission_income: "Ingreso por comisión",
  commission_expense: "Gasto por comisión",
  commission_payable: "Comisión por pagar",
  withholding_payable: "Retenciones por pagar",
  interest_income: "Ingreso por interés",
  supplier_advance: "Anticipos a proveedores"
};

interface JournalLineDraft {
  account_id: string;
  debit: string;
  credit: string;
  memo: string;
}

export function JournalEntryForm({
  accounts,
  reasons,
  entry,
  today,
  onCancel
}: {
  accounts: Pick<AccountOption, "id" | "code" | "name">[];
  reasons: string[];
  entry?: JournalEntry;
  today: string;
  onCancel?: () => void;
}) {
  const create = useToastAction(createJournalEntryAction);
  const update = useToastAction(updateJournalEntryAction);
  // Alta rápida (`docs/alta-rapida.md`): el motivo que falta se crea desde la etiqueta y queda seleccionado.
  const [reasonDialogOpen, setReasonDialogOpen] = useState(false);
  const [createdReasons, setCreatedReasons] = useState<string[]>([]);
  const [reason, setReason] = useState(entry?.reason || "none");
  const reasonOptions = mergeCreatedNames(reasons, createdReasons);
  const initialCurrency = entry?.lines[0]?.currency ?? "DOP";
  const [exchangeRate, setExchangeRate] = useState(entry?.lines[0]?.exchange_rate ? String(entry.lines[0].exchange_rate) : "");
  const [lines, setLines] = useState<JournalLineDraft[]>(entry
    ? entry.lines.map((line) => ({
      account_id: line.account_id,
      debit: line.debit ? String(line.debit) : "",
      credit: line.credit ? String(line.credit) : "",
      memo: line.memo ?? ""
    }))
    : [{ account_id: "", debit: "", credit: "", memo: "" }, { account_id: "", debit: "", credit: "", memo: "" }]);
  const [currency, setCurrency] = useState(initialCurrency);
  const debitTotal = lines.reduce((sum, line) => sum + (Number(line.debit) || 0), 0);
  const creditTotal = lines.reduce((sum, line) => sum + (Number(line.credit) || 0), 0);
  const difference = Math.round((debitTotal - creditTotal) * 100) / 100;
  const missingAccount = lines.findIndex((line) => !line.account_id);
  const validationMessage = missingAccount >= 0
    ? `Selecciona la cuenta de la línea ${missingAccount + 1}.`
    : lines.some((line) => (Number(line.debit) > 0) === (Number(line.credit) > 0))
      ? "Cada línea debe tener un débito o un crédito positivo."
      : difference !== 0
        ? "El asiento debe estar balanceado."
        : currency === "USD" && !(Number(exchangeRate) > 0)
          ? "Indica una tasa de cambio positiva."
          : null;
  const action = entry ? update : create;
  const setLine = (index: number, key: keyof JournalLineDraft, value: string) =>
    setLines((current) => current.map((line, row) => row === index ? { ...line, [key]: value } : line));

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <form action={action.submit} className="space-y-3">
        {entry ? <input type="hidden" name="entry_id" value={entry.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor={`${entry?.id ?? "new"}-entry-date`}>Fecha</Label>
            <Input id={`${entry?.id ?? "new"}-entry-date`} name="entry_date" type="date" defaultValue={entry?.entry_date ?? today} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${entry?.id ?? "new"}-entry-description`}>Descripción</Label>
            <Input id={`${entry?.id ?? "new"}-entry-description`} name="description" defaultValue={entry?.description} required />
          </div>
          <div className="space-y-1">
            <QuickCreateLabel htmlFor={`${entry?.id ?? "new"}-entry-reason`} onCreate={() => setReasonDialogOpen(true)}>Motivo</QuickCreateLabel>
            <Select name="reason" value={reason} onValueChange={setReason}>
              <SelectTrigger id={`${entry?.id ?? "new"}-entry-reason`}><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin motivo</SelectItem>
                {reasonOptions.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${entry?.id ?? "new"}-document-number`}>N.º de documento</Label>
            <Input id={`${entry?.id ?? "new"}-document-number`} name="document_number" placeholder="Automático si se deja vacío" defaultValue={entry?.document_number ?? ""} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${entry?.id ?? "new"}-currency`}>Moneda</Label>
            <Select name="currency" value={currency} onValueChange={setCurrency}>
              <SelectTrigger id={`${entry?.id ?? "new"}-currency`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${entry?.id ?? "new"}-exchange-rate`}>Tasa (solo USD)</Label>
            <Input id={`${entry?.id ?? "new"}-exchange-rate`} name="exchange_rate" type="number" min="0.000001" step="0.000001" value={exchangeRate} onChange={(event) => setExchangeRate(event.target.value)} disabled={currency !== "USD"} required={currency === "USD"} />
          </div>
        </div>
        <div className="space-y-2">
          <div className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[minmax(12rem,2fr)_1fr_1fr_minmax(8rem,1fr)_auto]">
            <span>Cuenta</span><span>Débito</span><span>Crédito</span><span>Memo</span><span />
          </div>
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-[minmax(12rem,2fr)_1fr_1fr_minmax(8rem,1fr)_auto]">
              <Select value={line.account_id || "none"} onValueChange={(value) => setLine(index, "account_id", value === "none" ? "" : value)}>
                <SelectTrigger aria-label={`Cuenta de la línea ${index + 1}`}><SelectValue placeholder="Selecciona cuenta" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Selecciona cuenta</SelectItem>
                  {accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input aria-label={`Débito línea ${index + 1}`} type="number" min="0" step="0.01" placeholder="Débito" value={line.debit} onChange={(event) => setLine(index, "debit", event.target.value)} />
              <Input aria-label={`Crédito línea ${index + 1}`} type="number" min="0" step="0.01" placeholder="Crédito" value={line.credit} onChange={(event) => setLine(index, "credit", event.target.value)} />
              <Input aria-label={`Memo línea ${index + 1}`} placeholder="Memo" value={line.memo} onChange={(event) => setLine(index, "memo", event.target.value)} />
              <Button type="button" size="sm" variant="outline" aria-label={`Quitar línea ${index + 1}`} disabled={lines.length <= 2} onClick={() => setLines((current) => current.filter((_, row) => row !== index))}>Quitar</Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setLines((current) => [...current, { account_id: "", debit: "", credit: "", memo: "" }])}>Agregar línea</Button>
        </div>
        <input type="hidden" name="lines" value={JSON.stringify(lines.map((line) => ({
          account_id: line.account_id,
          debit: Number(line.debit) || 0,
          credit: Number(line.credit) || 0,
          memo: line.memo,
          currency,
          exchange_rate: currency === "USD" ? Number(exchangeRate) || 0 : null
        })))} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
          <p>Débito {fmtMoney(debitTotal, currency)} · Crédito {fmtMoney(creditTotal, currency)} · <span className={difference === 0 ? "text-emerald-600" : "text-destructive"}>Diferencia {fmtMoney(Math.abs(difference), currency)}</span></p>
          <div className="flex gap-2">
            {onCancel ? <Button type="button" size="sm" variant="outline" onClick={onCancel}>Cancelar</Button> : null}
            <Button type="submit" size="sm" disabled={action.pending || validationMessage !== null} aria-describedby={validationMessage ? `${entry?.id ?? "new"}-entry-validation` : undefined}>
              {entry ? "Guardar cambios" : "Guardar asiento"}
            </Button>
          </div>
        </div>
        {validationMessage ? <p id={`${entry?.id ?? "new"}-entry-validation`} className="text-sm text-muted-foreground">{validationMessage}</p> : null}
      </form>
      <NewJournalReasonDialog
        open={reasonDialogOpen}
        onOpenChange={setReasonDialogOpen}
        onCreated={(name) => {
          setCreatedReasons((current) => mergeCreatedNames(current, [name]));
          setReason(name);
        }}
      />
    </div>
  );
}

function EntryRow({ entry, today, accounts, reasons }: { entry: JournalEntry; today: string; accounts: AccountOption[]; reasons: string[] }) {
  const canJournal = useCan("accounting.journal");
  const canPost = useCan("accounting.post");
  const post = useToastAction(postJournalEntryAction);
  const reverse = useToastAction(reverseJournalEntryAction);
  const clone = useToastAction(cloneJournalEntryAction);
  const remove = useToastAction(deleteJournalEntryAction);
  const [editing, setEditing] = useState(false);
  const total = entry.lines.reduce((sum, line) => sum + Number(line.debit), 0);

  return (
    <li className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">#{entry.entry_no} · {entry.description}</p>
          <p className="text-xs text-muted-foreground">{fmtDate(entry.entry_date)} · {fmtMoney(total, entry.lines[0]?.currency ?? "DOP")}{entry.document_number ? ` · Doc. ${entry.document_number}` : ""}</p>
          <p className="text-xs text-muted-foreground">Motivo: {entry.reason ?? "—"} · Registrado por: {entry.created_by_name ?? "—"}</p>
          {(entry.invoice_label || entry.vehicle_label || entry.customer_label) ? (
            <p className="text-xs text-muted-foreground">
              {[
                entry.invoice_label ? `Factura: ${entry.invoice_label}` : null,
                entry.vehicle_label ? `Vehículo: ${entry.vehicle_label}` : null,
                entry.customer_label ? `Cliente: ${entry.customer_label}` : null
              ].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
        <Badge variant={entry.status === "posted" ? "default" : entry.status === "reversed" ? "outline" : "secondary"}>
          {entry.status === "posted" ? "Contabilizado" : entry.status === "reversed" ? "Reversado" : "Borrador"}
        </Badge>
      </div>
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {entry.lines.map((line, index) => (
          <li key={`${entry.id}-${index}`}>
            {line.code} · {line.name}: débito {fmtMoney(line.debit, line.currency)} / crédito {fmtMoney(line.credit, line.currency)}{line.memo ? ` · ${line.memo}` : ""}
          </li>
        ))}
      </ul>
      {(canJournal || canPost) && entry.status === "draft" ? (
        <div className="flex flex-wrap gap-2">
          {canJournal ? <Button type="button" size="sm" variant="outline" onClick={() => setEditing(!editing)}>{editing ? "Cancelar edición" : "Editar"}</Button> : null}
          {canPost ? <form action={post.submit}>
            <input type="hidden" name="entry_id" value={entry.id} />
            <Button type="submit" size="sm" disabled={post.pending}>Contabilizar</Button>
          </form> : null}
          {canJournal ? <form action={remove.submit} onSubmit={(event) => {
            if (!window.confirm(`¿Eliminar el borrador #${entry.entry_no}?`)) event.preventDefault();
          }}>
            <input type="hidden" name="entry_id" value={entry.id} />
            <Button type="submit" size="sm" variant="destructive" disabled={remove.pending}>Eliminar</Button>
          </form> : null}
        </div>
      ) : null}
      {canJournal ? (
        <form action={clone.submit}>
          <input type="hidden" name="entry_id" value={entry.id} />
          <Button type="submit" size="sm" variant="outline" disabled={clone.pending}>Clonar</Button>
        </form>
      ) : null}
      {canJournal && editing && entry.status === "draft" ? <JournalEntryForm accounts={accounts} reasons={reasons} entry={entry} today={today} onCancel={() => setEditing(false)} /> : null}
      {canPost && entry.status === "posted" && (isFinanceMovementSource(entry.source_type) || isPettyCashSource(entry.source_type)) ? (
        <p className="text-xs text-muted-foreground">
          {isFinanceMovementSource(entry.source_type)
            ? "Nace de un movimiento de Finanzas: para reversarlo, anula el movimiento (o la transferencia) en Finanzas."
            : pettyCashReversalMessage(entry.source_type)}
        </p>
      ) : null}
      {canPost && entry.status === "posted" && !isFinanceMovementSource(entry.source_type) && !isPettyCashSource(entry.source_type) ? (
        <form action={reverse.submit} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="entry_id" value={entry.id} />
          <div className="space-y-1">
            <Label htmlFor={`reversal-date-${entry.id}`}>Fecha reverso</Label>
            <Input id={`reversal-date-${entry.id}`} name="reversal_date" type="date" defaultValue={today} required />
          </div>
          <div className="min-w-48 flex-1 space-y-1">
            <Label htmlFor={`reversal-reason-${entry.id}`}>Motivo</Label>
            <Input id={`reversal-reason-${entry.id}`} name="reason" required />
          </div>
          <Button type="submit" size="sm" variant="outline" disabled={reverse.pending}>Reversar</Button>
        </form>
      ) : null}
    </li>
  );
}

function PeriodRow({ period, canEdit }: { period: { id: string; name: string; starts_on: string; ends_on: string; status: string }; canEdit: boolean }) {
  const reopen = useToastAction(reopenAccountingPeriodAction);
  const isOpen = period.status === "open";

  return (
    <li className="space-y-2 border-b pb-2 last:border-0">
      <div className="flex justify-between gap-3">
        <span>{period.name} · {fmtDate(period.starts_on)} – {fmtDate(period.ends_on)}</span>
        <Badge variant={isOpen ? "default" : "outline"}>{isOpen ? "Abierto" : "Cerrado"}</Badge>
      </div>
      {canEdit ? (
        isOpen ? (
          <Link href="/accounting/periods#monthly-close" className="text-sm underline underline-offset-4">
            Revisar requisitos de cierre
          </Link>
        ) : (
          <form action={reopen.submit} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="period_id" value={period.id} />
            <Input name="reason" className="h-8 max-w-sm" placeholder="Motivo de reapertura" required />
            <Button type="submit" size="sm" variant="outline" disabled={reopen.pending}>Reabrir período</Button>
          </form>
        )
      ) : null}
    </li>
  );
}

function EventRow({ event, canEdit }: { event: AccountingEvent; canEdit: boolean }) {
  const retry = useToastAction(retryAccountingEventAction);
  const variant = event.status === "processed" ? "default" : event.status === "failed" ? "destructive" : event.status === "superseded" ? "outline" : "secondary";
  const label = event.status === "processed" ? "Contabilizado" : event.status === "failed" ? "Fallido" : event.status === "superseded" ? "Reemplazado por factura" : "Pendiente";
  return (
    <li className="space-y-1 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{EVENT_TYPE_LABELS[event.event_type] ?? event.event_type} · {eventSourceLabel(event.source_type, EVENT_SOURCE_LABELS)}</p>
          <p className="font-mono text-xs text-muted-foreground">{event.source_id}</p>
        </div>
        <Badge variant={variant}>{label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">Intentos: {event.attempts}</p>
      {canEdit && (event.status === "pending" || event.status === "failed") ? (
        <form action={retry.submit}>
          <input type="hidden" name="event_id" value={event.id} />
          <Button type="submit" size="sm" variant="outline" disabled={retry.pending}>Reintentar</Button>
        </form>
      ) : null}
    </li>
  );
}

function AccountRow({ account, accounts, canEdit }: { account: AccountOption; accounts: AccountOption[]; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const update = useToastAction(updateAccountingAccountAction);
  const clone = useToastAction(cloneAccountingAccountAction);
  const accountGroup = account.group_key ?? account.type;
  const supportsCurrent = accountGroup === "asset" || accountGroup === "liability";

  return (
    <li className="space-y-2 rounded-lg border p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{account.code} · {account.name}</span>
        <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <span>
            {ACCOUNT_GROUP_LABELS[accountGroup] ?? account.type}
            {supportsCurrent ? (account.is_current === false ? " · no corriente" : " · corriente") : ""}
            {account.cash_flow_category && account.cash_flow_category !== "none" ? ` · ${CASH_FLOW_LABELS[account.cash_flow_category] ?? account.cash_flow_category}` : ""}
            {account.is_active ? "" : " · inactiva"}
          </span>
          {canEdit ? (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => { setEditing(!editing); setCloning(false); }}>
                {editing ? "Cancelar" : "Editar"}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => { setCloning(!cloning); setEditing(false); }}>
                {cloning ? "Cerrar" : "Clonar"}
              </Button>
              <form action={update.submit} onSubmit={(event) => {
                if (!window.confirm(`¿${account.is_active ? "Desactivar" : "Reactivar"} ${account.code} · ${account.name}?`)) event.preventDefault();
              }}>
                <input type="hidden" name="account_id" value={account.id} />
                <input type="hidden" name="is_active" value={String(!account.is_active)} />
                <Button type="submit" size="sm" variant="outline" disabled={update.pending}>
                  {account.is_active ? "Desactivar" : "Reactivar"}
                </Button>
              </form>
            </>
          ) : null}
        </span>
      </div>
      {canEdit && cloning ? (
        <form action={clone.submit} className="flex flex-wrap items-end gap-2 border-t pt-2">
          <input type="hidden" name="source_account_id" value={account.id} />
          <div className="space-y-1">
            <Label htmlFor={`account-clone-code-${account.id}`}>Nuevo código</Label>
            <Input id={`account-clone-code-${account.id}`} name="code" defaultValue={`${account.code}-C`} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`account-clone-name-${account.id}`}>Nuevo nombre</Label>
            <Input id={`account-clone-name-${account.id}`} name="name" defaultValue={`${account.name} (copia)`} required />
          </div>
          <Button type="submit" size="sm" disabled={clone.pending}>Clonar cuenta</Button>
        </form>
      ) : null}
      {canEdit && editing ? (
        <form action={update.submit} className="flex flex-wrap items-end gap-2 border-t pt-2">
          <input type="hidden" name="account_id" value={account.id} />
          <div className="space-y-1">
            <Label htmlFor={`account-edit-name-${account.id}`}>Nombre</Label>
            <Input id={`account-edit-name-${account.id}`} name="name" defaultValue={account.name} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`account-edit-parent-${account.id}`}>Cuenta padre</Label>
            <Select name="parent_id" defaultValue={account.parent_id ?? "none"}>
              <SelectTrigger id={`account-edit-parent-${account.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sin padre</SelectItem>
                {getAccountParentOptions(account, accounts).map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id}>{candidate.code} · {candidate.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`account-edit-postable-${account.id}`}>Imputable</Label>
            <Select name="is_postable" defaultValue={String(account.is_postable)}>
              <SelectTrigger id={`account-edit-postable-${account.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="true">Sí</SelectItem>
                <SelectItem value="false">No</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {supportsCurrent ? (
            <div className="space-y-1">
              <Label htmlFor={`account-edit-current-${account.id}`}>Clasificación</Label>
              <Select name="is_current" defaultValue={String(account.is_current ?? true)}>
                <SelectTrigger id={`account-edit-current-${account.id}`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Corriente</SelectItem>
                  <SelectItem value="false">No corriente</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="space-y-1">
            <Label htmlFor={`account-edit-cashflow-${account.id}`}>Flujo de efectivo</Label>
            <Select name="cash_flow_category" defaultValue={account.cash_flow_category || "none"}>
              <SelectTrigger id={`account-edit-cashflow-${account.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(CASH_FLOW_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="sm" disabled={update.pending}>Guardar</Button>
        </form>
      ) : null}
    </li>
  );
}

const RECON_STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  reconciled: { label: "Conciliado", variant: "default" },
  pending: { label: "Pendiente", variant: "secondary" },
  failed: { label: "Fallido", variant: "destructive" },
  amount_mismatch: { label: "Diferencia", variant: "destructive" },
  missing: { label: "Sin asiento", variant: "outline" },
  superseded: { label: "Reemplazado por factura", variant: "outline" }
};

export function AccountingClient({
  accounts,
  periods,
  entries,
  reasons,
  postingRules,
  accountingEvents,
  reconciliationRows = [],
  failedAccountingEventsCount
}: {
  accounts: AccountOption[];
  periods: { id: string; name: string; starts_on: string; ends_on: string; status: string }[];
  entries: JournalEntry[];
  reasons: string[];
  postingRules: PostingRule[];
  accountingEvents: AccountingEvent[];
  reconciliationRows?: ReconciliationRow[];
  failedAccountingEventsCount: number | null;
}) {
  const canPeriods = useCan("accounting.periods");
  const canCatalog = useCan("accounting.catalog");
  const canRules = useCan("accounting.posting_rules");
  const canRecovery = useCan("accounting.event_recovery");
  const canJournal = useCan("accounting.journal");
  const [traceFilter, setTraceFilter] = useState("");
  const accountForm = useToastAction(createAccountingAccountAction);
  const [newAccountType, setNewAccountType] = useState("asset");
  const [newAccountParent, setNewAccountParent] = useState("none");
  const periodForm = useToastAction(createAccountingPeriodAction);
  const ruleForm = useToastAction(saveAccountingPostingRuleAction);
  const [ruleEvent, setRuleEvent] = useState("");
  const [ruleRole, setRuleRole] = useState("");
  const ruleRoles = rolesForEventType(ruleEvent);
  const [recoveryState, recoverEvents, recoveryPending] = useActionState(
    async (_previous: { error?: string; success?: string }, formData: FormData) => {
      const result = await recoverFailedAccountingEventsAction(_previous, formData);
      if (result.error) toast.error(result.error);
      if (result.success) toast.success(result.success);
      return result;
    },
    {}
  );
  const today = new Date().toISOString().slice(0, 10);
  const postableAccounts = accounts.filter((account) => account.is_active && account.is_postable);
  const activePeriods = periods.filter((period) => period.status === "open");
  const normalizedFilter = traceFilter.trim().toLowerCase();
  const filteredEntries = normalizedFilter
    ? entries.filter((entry) =>
      [entry.description, entry.invoice_label, entry.vehicle_label, entry.customer_label, `#${entry.entry_no}`]
        .some((value) => value?.toLowerCase().includes(normalizedFilter))
    )
    : entries;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Períodos contables</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {canPeriods ? <form action={periodForm.submit} className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="period-name">Nombre</Label>
              <Input id="period-name" name="name" placeholder="2026" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="period-start">Inicio</Label>
              <Input id="period-start" name="starts_on" type="date" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="period-end">Fin</Label>
              <Input id="period-end" name="ends_on" type="date" required />
            </div>
            <Button type="submit" size="sm" disabled={periodForm.pending}>Crear período</Button>
          </form> : null}
          <ul className="space-y-2 text-sm">
            {periods.map((period) => <PeriodRow key={period.id} period={period} canEdit={canPeriods} />)}
          </ul>
          {canPeriods && activePeriods.length === 0 ? <p className="text-sm text-muted-foreground">Crea un período abierto antes de contabilizar asientos.</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Catálogo de cuentas</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><a href="/api/accounting/catalog/export?format=pdf&status=all">Exportar PDF</a></Button>
            <Button asChild size="sm" variant="outline"><a href="/api/accounting/catalog/export?format=xlsx&status=all">Exportar Excel</a></Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {canCatalog ? <form action={accountForm.submit} className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="account-code">Código</Label>
              <Input id="account-code" name="code" placeholder="1100" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-name">Nombre</Label>
              <Input id="account-name" name="name" placeholder="Caja" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-type">Grupo</Label>
              <Select name="group_key" value={newAccountType} onValueChange={(value) => { setNewAccountType(value); setNewAccountParent("none"); }}>
                <SelectTrigger id="account-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ACCOUNT_GROUP_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-parent">Cuenta padre (opcional)</Label>
              <Select name="parent_id" value={newAccountParent} onValueChange={setNewAccountParent}>
                <SelectTrigger id="account-parent"><SelectValue placeholder="Sin padre" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin padre</SelectItem>
                  {(accounts ?? []).filter((account) => (account.group_key ?? account.type) === newAccountType).map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-postable">Imputable</Label>
              <Select name="is_postable" defaultValue="true">
                <SelectTrigger id="account-postable"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Sí</SelectItem>
                  <SelectItem value="false">No</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {newAccountType === "asset" || newAccountType === "liability" ? (
              <div className="space-y-1">
                <Label htmlFor="account-current">Clasificación</Label>
                <Select name="is_current" defaultValue="true">
                  <SelectTrigger id="account-current"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Corriente</SelectItem>
                    <SelectItem value="false">No corriente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="account-cashflow">Flujo de efectivo</Label>
              <Select name="cash_flow_category" defaultValue="none">
                <SelectTrigger id="account-cashflow"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CASH_FLOW_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" size="sm" disabled={accountForm.pending}>Crear cuenta</Button>
          </form> : null}
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {accounts.map((account) => <AccountRow key={account.id} account={account} accounts={accounts} canEdit={canCatalog} />)}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Reglas de contabilización</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {canRules ? <form action={ruleForm.submit} className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="rule-event">Evento</Label>
              <Select name="event_type" required value={ruleEvent} onValueChange={(value) => {
                setRuleEvent(value);
                if (!rolesForEventType(value).includes(ruleRole as never)) setRuleRole("");
              }}>
                <SelectTrigger id="rule-event"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((event) => <SelectItem key={event} value={event}>{EVENT_TYPE_LABELS[event] ?? event}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-role">Rol</Label>
              <Select name="role" required value={ruleRole} onValueChange={setRuleRole} disabled={!ruleEvent}>
                <SelectTrigger id="rule-role"><SelectValue placeholder={ruleEvent ? "Selecciona" : "Elige primero el evento"} /></SelectTrigger>
                <SelectContent>
                  {ruleRoles.map((value) => <SelectItem key={value} value={value}>{ROLE_LABELS[value] ?? value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-account">Cuenta</Label>
              <Select name="account_id" required>
                <SelectTrigger id="rule-account"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {postableAccounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={ruleForm.pending}>Guardar regla</Button>
            </div>
          </form> : null}
          <p className="text-xs text-muted-foreground">Las reglas se guardan como borrador operativo. No activan contabilidad productiva por sí solas.</p>
          <ul className="space-y-1 text-sm">
            {postingRules.map((rule) => {
              const account = accounts.find((candidate) => candidate.id === rule.account_id);
              return (
                <li key={rule.id} className="flex justify-between gap-2">
                  <span>{EVENT_TYPE_LABELS[rule.event_type] ?? rule.event_type} · {ROLE_LABELS[rule.role] ?? rule.role} ({rule.side === "debit" ? "débito" : "crédito"})</span>
                  <span className="text-muted-foreground">{account ? `${account.code} · ${account.name}` : rule.account_id}</span>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Eventos contables</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
            <p className="text-muted-foreground">Eventos fallidos: {failedAccountingEventsCount ?? "No disponible"}</p>
            {canRecovery && failedAccountingEventsCount !== null && failedAccountingEventsCount > 0 ? (
              <form action={recoverEvents}>
                <Button type="submit" size="sm" variant="outline" disabled={recoveryPending}>
                  {recoveryPending ? "Procesando lote…" : retryFailedEventsLabel(failedAccountingEventsCount)}
                </Button>
              </form>
            ) : null}
            {recoveryState.success || recoveryState.error ? (
              <p className="basis-full text-xs text-muted-foreground">{recoveryState.success ?? recoveryState.error}</p>
            ) : null}
          </div>
          {accountingEvents.length > 0 ? (
            <ul className="space-y-2">{accountingEvents.map((event) => <EventRow key={event.id} event={event} canEdit={canRecovery} />)}</ul>
          ) : <p className="text-sm text-muted-foreground">{failedAccountingEventsCount === null ? "No se pudo consultar el conteo de eventos fallidos." : failedAccountingEventsCount > 0 ? "No hay eventos fallidos entre los 50 más recientes." : "No hay eventos pendientes."}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Asientos</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {canJournal ? <JournalEntryForm accounts={postableAccounts} reasons={reasons} today={today} /> : null}

          <div className="space-y-1">
            <Label htmlFor="trace-filter">Buscar por vehículo, VIN, factura o cliente</Label>
            <Input
              id="trace-filter"
              value={traceFilter}
              onChange={(event) => setTraceFilter(event.target.value)}
              placeholder="Ej. FAC-0001, VIN, nombre del cliente..."
            />
          </div>

          {filteredEntries.length > 0 ? (
            <ul className="space-y-3">
              {filteredEntries.map((entry) => <EntryRow key={entry.id} entry={entry} today={today} accounts={postableAccounts} reasons={reasons} />)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No hay asientos que coincidan con el filtro.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2">
            <span>Conciliación operativa (factura, costo y cobro)</span>
            <Link href="/accounting/event-reconciliation" className="text-sm font-normal underline underline-offset-4">Ver conciliación completa</Link>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {reconciliationRows.length > 0 ? (
            <ul className="space-y-2 text-sm">
              {reconciliationRows.map((row) => {
                const statusInfo = RECON_STATUS_LABELS[row.reconciliation_status] ?? { label: row.reconciliation_status, variant: "outline" as const };
                return (
                  <li key={`${row.source_type}-${row.source_id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5">
                    <div>
                      <p className="font-medium">{row.event_scope} · {row.document_no}</p>
                      <p className="text-xs text-muted-foreground">
                        {fmtDate(row.event_date)} · Esperado {fmtMoney(row.expected_amount, row.currency)} · Contabilizado {fmtMoney(row.posted_amount, row.currency)}
                        {row.entry_no ? ` · Asiento #${row.entry_no}` : ""}
                      </p>
                      {row.last_error ? <p className="text-xs text-destructive">{row.last_error}</p> : null}
                    </div>
                    <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No hay operaciones registradas para conciliar.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
