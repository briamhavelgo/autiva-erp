"use client";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtDate, fmtMoney } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import {
  closeAccountingPeriodAction,
  createAccountingAccountAction,
  createAccountingPeriodAction,
  createJournalEntryAction,
  postJournalEntryAction,
  reopenAccountingPeriodAction,
  retryAccountingEventAction,
  reverseJournalEntryAction,
  saveAccountingPostingRuleAction
} from "./actions";

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingreso",
  expense: "Gasto"
};

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
  is_active: boolean;
  is_postable: boolean;
}

interface EntryLine {
  debit: number;
  credit: number;
  currency: string;
  code: string;
  name: string;
}

interface JournalEntry {
  id: string;
  entry_no: number;
  entry_date: string;
  description: string;
  status: string;
  reversal_of: string | null;
  lines: EntryLine[];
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
  last_error: string | null;
  created_at: string;
}

const EVENT_TYPES = [
  "sale_credit", "sale_cash", "cost_of_sale", "purchase_credit",
  "supplier_payment_withholding", "customer_collection", "consignment_sale",
  "commission_accrued", "commission_paid", "interest_income", "transfer", "credit_note"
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
  cost_of_sales: "Costo de venta",
  consignment_payable: "Por pagar a tercero",
  commission_income: "Ingreso por comisión",
  commission_expense: "Gasto por comisión",
  commission_payable: "Comisión por pagar",
  withholding_payable: "Retenciones por pagar",
  interest_income: "Ingreso por interés"
};

function EntryRow({ entry, today }: { entry: JournalEntry; today: string }) {
  const post = useToastAction(postJournalEntryAction);
  const reverse = useToastAction(reverseJournalEntryAction);
  const total = entry.lines.reduce((sum, line) => sum + Number(line.debit), 0);

  return (
    <li className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">#{entry.entry_no} · {entry.description}</p>
          <p className="text-xs text-muted-foreground">{fmtDate(entry.entry_date)} · {fmtMoney(total, entry.lines[0]?.currency ?? "DOP")}</p>
        </div>
        <Badge variant={entry.status === "posted" ? "default" : entry.status === "reversed" ? "outline" : "secondary"}>
          {entry.status === "posted" ? "Contabilizado" : entry.status === "reversed" ? "Reversado" : "Borrador"}
        </Badge>
      </div>
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {entry.lines.map((line, index) => (
          <li key={`${entry.id}-${index}`}>
            {line.code} · {line.name}: débito {fmtMoney(line.debit, line.currency)} / crédito {fmtMoney(line.credit, line.currency)}
          </li>
        ))}
      </ul>
      {entry.status === "draft" ? (
        <form action={post.submit}>
          <input type="hidden" name="entry_id" value={entry.id} />
          <Button type="submit" size="sm" disabled={post.pending}>Contabilizar</Button>
        </form>
      ) : null}
      {entry.status === "posted" ? (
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

function PeriodRow({ period }: { period: { id: string; name: string; starts_on: string; ends_on: string; status: string } }) {
  const close = useToastAction(closeAccountingPeriodAction);
  const reopen = useToastAction(reopenAccountingPeriodAction);
  const isOpen = period.status === "open";

  return (
    <li className="space-y-2 border-b pb-2 last:border-0">
      <div className="flex justify-between gap-3">
        <span>{period.name} · {fmtDate(period.starts_on)} – {fmtDate(period.ends_on)}</span>
        <Badge variant={isOpen ? "default" : "outline"}>{isOpen ? "Abierto" : "Cerrado"}</Badge>
      </div>
      <form action={isOpen ? close.submit : reopen.submit} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="period_id" value={period.id} />
        <Input name="reason" className="h-8 max-w-sm" placeholder={isOpen ? "Motivo de cierre" : "Motivo de reapertura"} required />
        <Button type="submit" size="sm" variant="outline" disabled={close.pending || reopen.pending}>
          {isOpen ? "Cerrar período" : "Reabrir período"}
        </Button>
      </form>
    </li>
  );
}

function EventRow({ event }: { event: AccountingEvent }) {
  const retry = useToastAction(retryAccountingEventAction);
  const variant = event.status === "processed" ? "default" : event.status === "failed" ? "destructive" : "secondary";
  return (
    <li className="space-y-1 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{event.event_type} · {event.source_type}</p>
          <p className="font-mono text-xs text-muted-foreground">{event.source_id}</p>
        </div>
        <Badge variant={variant}>{event.status === "processed" ? "Contabilizado" : event.status === "failed" ? "Fallido" : "Pendiente"}</Badge>
      </div>
      {event.last_error ? <p className="text-xs text-destructive">{event.last_error}</p> : null}
      <p className="text-xs text-muted-foreground">Intentos: {event.attempts}</p>
      {event.status !== "processed" ? (
        <form action={retry.submit}>
          <input type="hidden" name="event_id" value={event.id} />
          <Button type="submit" size="sm" variant="outline" disabled={retry.pending}>Reintentar</Button>
        </form>
      ) : null}
    </li>
  );
}

export function AccountingClient({
  accounts,
  periods,
  entries,
  postingRules,
  accountingEvents
}: {
  accounts: AccountOption[];
  periods: { id: string; name: string; starts_on: string; ends_on: string; status: string }[];
  entries: JournalEntry[];
  postingRules: PostingRule[];
  accountingEvents: AccountingEvent[];
}) {
  const accountForm = useToastAction(createAccountingAccountAction);
  const periodForm = useToastAction(createAccountingPeriodAction);
  const entryForm = useToastAction(createJournalEntryAction);
  const ruleForm = useToastAction(saveAccountingPostingRuleAction);
  const today = new Date().toISOString().slice(0, 10);
  const postableAccounts = accounts.filter((account) => account.is_active && account.is_postable);
  const activePeriods = periods.filter((period) => period.status === "open");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Períodos contables</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form action={periodForm.submit} className="flex flex-wrap items-end gap-3">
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
          </form>
          <ul className="space-y-2 text-sm">
            {periods.map((period) => <PeriodRow key={period.id} period={period} />)}
          </ul>
          {activePeriods.length === 0 ? <p className="text-sm text-muted-foreground">Crea un período abierto antes de contabilizar asientos.</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Catálogo de cuentas</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form action={accountForm.submit} className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="account-code">Código</Label>
              <Input id="account-code" name="code" placeholder="1100" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-name">Nombre</Label>
              <Input id="account-name" name="name" placeholder="Caja" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-type">Tipo</Label>
              <Select name="type" defaultValue="asset">
                <SelectTrigger id="account-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account-parent">Cuenta padre (opcional)</Label>
              <Select name="parent_id">
                <SelectTrigger id="account-parent"><SelectValue placeholder="Sin padre" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" size="sm" disabled={accountForm.pending}>Crear cuenta</Button>
          </form>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {accounts.map((account) => (
              <li key={account.id} className="flex justify-between gap-2">
                <span>{account.code} · {account.name}</span>
                <span className="text-muted-foreground">{ACCOUNT_TYPE_LABELS[account.type] ?? account.type}{account.is_active ? "" : " · inactiva"}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Reglas de contabilización</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form action={ruleForm.submit} className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="rule-event">Evento</Label>
              <Select name="event_type" required>
                <SelectTrigger id="rule-event"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((event) => <SelectItem key={event} value={event}>{event}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-role">Rol</Label>
              <Select name="role" required>
                <SelectTrigger id="rule-role"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {Object.entries(ROLE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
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
          </form>
          <p className="text-xs text-muted-foreground">Las reglas se guardan como borrador operativo. No activan contabilidad productiva por sí solas.</p>
          <ul className="space-y-1 text-sm">
            {postingRules.map((rule) => {
              const account = accounts.find((candidate) => candidate.id === rule.account_id);
              return (
                <li key={rule.id} className="flex justify-between gap-2">
                  <span>{rule.event_type} · {ROLE_LABELS[rule.role] ?? rule.role} ({rule.side === "debit" ? "débito" : "crédito"})</span>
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
          {accountingEvents.length > 0 ? (
            <ul className="space-y-2">{accountingEvents.map((event) => <EventRow key={event.id} event={event} />)}</ul>
          ) : <p className="text-sm text-muted-foreground">No hay eventos pendientes.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Asientos</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form action={entryForm.submit} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="entry-date">Fecha</Label>
              <Input id="entry-date" name="entry_date" type="date" defaultValue={today} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-description">Descripción</Label>
              <Input id="entry-description" name="description" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-debit">Cuenta débito</Label>
              <Select name="debit_account_id" required>
                <SelectTrigger id="entry-debit"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {postableAccounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-credit">Cuenta crédito</Label>
              <Select name="credit_account_id" required>
                <SelectTrigger id="entry-credit"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                <SelectContent>
                  {postableAccounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-amount">Importe</Label>
              <Input id="entry-amount" name="amount" type="number" min="0.01" step="0.01" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-currency">Moneda</Label>
              <Select name="currency" defaultValue="DOP">
                <SelectTrigger id="entry-currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DOP">DOP</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-rate">Tasa (solo USD)</Label>
              <Input id="entry-rate" name="exchange_rate" type="number" min="0.000001" step="0.000001" />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" disabled={entryForm.pending}>Crear asiento</Button>
            </div>
          </form>

          {entries.length > 0 ? (
            <ul className="space-y-3">
              {entries.map((entry) => <EntryRow key={entry.id} entry={entry} today={today} />)}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aún no hay asientos.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
