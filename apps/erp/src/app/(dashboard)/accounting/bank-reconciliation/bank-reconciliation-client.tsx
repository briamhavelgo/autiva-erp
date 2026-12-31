"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtMoneyDecimal } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import {
  closeBankReconciliationAction,
  createBankChargeCreditFromLineAction,
  discardBankLineAction,
  importBankStatementAction,
  matchBankLineAction,
  reopenBankReconciliationAction,
  resolveDuplicateBankStatementMatchAction,
  reverseBankImportAction,
  unmatchBankLineAction
} from "./actions";

interface BankConceptOption {
  id: string;
  name: string;
  direction: string;
  hasAccount: boolean;
}

interface BankAccountOption {
  id: string;
  name: string;
  currency: string;
}

interface ImportRow {
  id: string;
  fileName: string;
  currency: string;
  status: string;
  totalLines: number;
  importedAt: string;
  fileSha256: string;
}

interface LineRow {
  id: string;
  postedOn: string;
  description: string;
  reference: string | null;
  debitCents: number;
  creditCents: number;
  currency: string;
  status: string;
  reviewNote: string | null;
  suggestionStatus: "unique" | "ambiguous" | "none";
  candidates: Array<{ id: string; date: string; note: string | null; amountCents: number }>;
}

interface ConflictGroup {
  transactionId: string;
  transactionLabel: string;
  lines: Array<{ id: string; postedOn: string; reference: string | null; importId: string }>;
}

const STATUS_LABELS: Record<string, string> = {
  imported: "Importada",
  reversed: "Revertida",
  unmatched: "Pendiente",
  matched: "Conciliada",
  discarded: "Descartada"
};

export function BankReconciliationClient({
  accounts,
  selectedAccountId,
  month,
  exportFrom,
  exportTo,
  cutoffDate = exportTo,
  priorInTransit = [],
  summary,
  differenceCents,
  page,
  totalPages,
  totalLines,
  previousHref,
  nextHref,
  imports,
  lines,
  conflictGroups,
  concepts = [],
  canEdit,
  reconciliation = { status: "open", cutoffDate: exportTo, statementBalanceCents: null, reopenReason: null },
  criteria = { dayTolerance: 3, matchByReference: false, amountToleranceCents: 0 },
  unmatchedTransactions = []
}: {
  accounts: BankAccountOption[];
  selectedAccountId: string;
  month: string;
  exportFrom: string;
  exportTo: string;
  cutoffDate?: string;
  priorInTransit?: Array<{ id: string; date: string; type: string; amount: number; note?: string | null; counterparty?: string | null }>;
  summary: {
    openingBalanceCents: number;
    closingBookBalance: number;
    currentBookBalance: number;
    statementBalance: number | null;
    inTransit: number;
    inTransitCents: number;
    priorInTransitCents: number;
    depositsInTransitCents: number;
    outstandingChecksCents: number;
    reconciledCount: number;
    conflictCount: number;
    currency: string;
  };
  differenceCents: number | null;
  page: number;
  totalPages: number;
  totalLines: number;
  previousHref?: string;
  nextHref?: string;
  imports: ImportRow[];
  lines: LineRow[];
  conflictGroups: ConflictGroup[];
  concepts?: BankConceptOption[];
  canEdit: boolean;
  reconciliation?: {
    status: "open" | "closed";
    cutoffDate: string;
    statementBalanceCents: number | null;
    reopenReason: string | null;
  };
  criteria?: {
    dayTolerance: number;
    matchByReference: boolean;
    amountToleranceCents: number;
  };
  unmatchedTransactions?: Array<{
    id: string;
    date: string;
    type: string;
    amountCents: number;
    note: string | null;
    counterparty: string | null;
  }>;
}) {
  const importAction = useToastAction(importBankStatementAction);
  const chargeCreditAction = useToastAction(createBankChargeCreditFromLineAction);
  const matchAction = useToastAction(matchBankLineAction);
  const unmatchAction = useToastAction(unmatchBankLineAction);
  const discardAction = useToastAction(discardBankLineAction);
  const reverseAction = useToastAction(reverseBankImportAction);
  const resolveConflictAction = useToastAction(resolveDuplicateBankStatementMatchAction);
  const closeAction = useToastAction(closeBankReconciliationAction);
  const reopenAction = useToastAction(reopenBankReconciliationAction);
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [filterMonth, setFilterMonth] = useState(month);
  const [filterCutoff, setFilterCutoff] = useState(cutoffDate);

  const isClosed = reconciliation.status === "closed";
  const [filterFrom, filterTo] = /^\d{4}-\d{2}$/.test(filterMonth)
    ? [`${filterMonth}-01`, new Date(Date.UTC(Number(filterMonth.slice(0, 4)), Number(filterMonth.slice(5, 7)), 0)).toISOString().slice(0, 10)]
    : [undefined, undefined];
  const closingBalance = reconciliation.statementBalanceCents != null
    ? reconciliation.statementBalanceCents / 100
    : reconciliation.cutoffDate === cutoffDate
      ? summary.statementBalance
      : null;
  const [closingCutoffDate, setClosingCutoffDate] = useState(reconciliation.cutoffDate);
  const [statementBalance, setStatementBalance] = useState(closingBalance?.toFixed(2) ?? "");
  const pendingLines = lines.filter((l) => l.status === "unmatched");
  const selectedLinesCents = pendingLines
    .filter((l) => selectedLineIds.includes(l.id))
    .reduce((sum, l) => sum + (l.creditCents > 0 ? l.creditCents : -l.debitCents), 0);
  const selectedTxsCents = unmatchedTransactions
    .filter((t) => selectedTxIds.includes(t.id))
    .reduce((sum, t) => sum + (t.type === "income" ? t.amountCents : -t.amountCents), 0);
  const canManualMatch = canEdit && !isClosed && selectedLineIds.length > 0 && selectedTxIds.length > 0
    && (selectedLineIds.length === 1 || selectedTxIds.length === 1)
    && selectedLinesCents === selectedTxsCents;

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const reportUrl = (format: "pdf" | "xlsx" | "csv") =>
    `/api/accounting/bank-reconciliation/export?bank_account_id=${encodeURIComponent(selectedAccountId)}&month=${encodeURIComponent(month)}&cutoff_date=${encodeURIComponent(cutoffDate)}&format=${format}`;
  const movementsExportUrl = (format: "csv" | "xlsx") =>
    `/api/finance/movements/export?bank_account_id=${encodeURIComponent(selectedAccountId)}&from=${exportFrom}&to=${exportTo}&format=${format}`;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Cuenta, período y criterios</CardTitle>
          <Badge variant={isClosed ? "default" : "outline"}>{isClosed ? "Mes cerrado" : "Mes abierto"}</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <form method="get" action="/accounting/bank-reconciliation" className="grid gap-3 sm:grid-cols-7">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="filter_bank_account_id">Cuenta bancaria</Label>
              <select id="filter_bank_account_id" name="bank_account_id" defaultValue={selectedAccountId}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} ({account.currency})</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="month">Mes</Label><Input id="month" name="month" type="month" value={filterMonth} onChange={(event) => {
              const nextMonth = event.target.value;
              setFilterMonth(nextMonth);
              const nextTo = /^\d{4}-\d{2}$/.test(nextMonth)
                ? new Date(Date.UTC(Number(nextMonth.slice(0, 4)), Number(nextMonth.slice(5, 7)), 0)).toISOString().slice(0, 10)
                : "";
              setFilterCutoff(nextTo);
            }} /></div>
            <div className="space-y-1"><Label htmlFor="summary_cutoff_date">Fecha de corte del resumen</Label><Input id="summary_cutoff_date" name="cutoff_date" type="date" min={filterFrom} max={filterTo} value={filterCutoff} onChange={(event) => setFilterCutoff(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="days">Tolerancia días</Label><Input id="days" name="days" type="number" min={0} max={30} defaultValue={criteria.dayTolerance} /></div>
            <div className="space-y-1"><Label htmlFor="amount_tol">Tolerancia monto</Label><Input id="amount_tol" name="amount_tol" type="number" min={0} step="0.01" defaultValue={(criteria.amountToleranceCents / 100).toFixed(2)} /></div>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" name="ref" value="1" defaultChecked={criteria.matchByReference} />
                Ref. coincidente
              </label>
              <Button type="submit" size="sm">Aplicar</Button>
            </div>
          </form>
          <div className="flex flex-wrap gap-2">
            {selectedAccountId ? (
              <>
                <Button asChild size="sm" variant="default"><a href={reportUrl("pdf")}>Reporte PDF (firmas)</a></Button>
                <Button asChild size="sm" variant="outline"><a href={reportUrl("xlsx")}>Conciliación Excel</a></Button>
                <Button asChild size="sm" variant="outline"><a href={reportUrl("csv")}>Conciliación CSV</a></Button>
              </>
            ) : null}
            <Button asChild size="sm" variant="outline"><a href={movementsExportUrl("xlsx")}>Movimientos Excel</a></Button>
            <Button asChild size="sm" variant="outline"><a href={movementsExportUrl("csv")}>Movimientos CSV</a></Button>
          </div>
          {canEdit && selectedAccountId ? (
            <div className="rounded-lg border p-3">
              {!isClosed ? (
                <form action={closeAction.submit} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="bank_account_id" value={selectedAccountId} />
                  <input type="hidden" name="period_month" value={month} />
                  <div className="space-y-1">
                    <Label htmlFor="cutoff_date">Fecha de corte *</Label>
                     <Input id="cutoff_date" name="cutoff_date" type="date" min={exportFrom} max={exportTo} value={closingCutoffDate} onChange={(event) => {
                       setClosingCutoffDate(event.target.value);
                       setStatementBalance("");
                     }} required className="h-8" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="statement_balance">Saldo según banco</Label>
                     <Input id="statement_balance" name="statement_balance" type="number" step="0.01" value={statementBalance} onChange={(event) => setStatementBalance(event.target.value)} className="h-8 w-40" />
                  </div>
                  <Button type="submit" size="sm" disabled={closeAction.pending}>Cerrar conciliación del mes</Button>
                </form>
              ) : (
                <form action={reopenAction.submit} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="bank_account_id" value={selectedAccountId} />
                  <input type="hidden" name="period_month" value={month} />
                  <div className="space-y-1">
                    <Label htmlFor="reopen_reason">Motivo para reabrir {month} *</Label>
                    <Input id="reopen_reason" name="reason" minLength={5} placeholder="Ej. Ajuste en extracto del banco" required className="h-8 w-72" />
                  </div>
                  <Button type="submit" size="sm" variant="outline" disabled={reopenAction.pending}>Reabrir mes</Button>
                </form>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <section aria-label="Resumen del mes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Saldo inicial</p><p className="font-semibold">{fmtMoneyDecimal(summary.openingBalanceCents / 100, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Saldo al {cutoffDate}</p><p className="font-semibold">{fmtMoneyDecimal(summary.closingBookBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Saldo actual</p><p className="font-semibold">{fmtMoneyDecimal(summary.currentBookBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Según extracto</p><p className="font-semibold">{summary.statementBalance == null ? "N/D" : fmtMoneyDecimal(summary.statementBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Diferencia (extracto − libros)</p><p className="font-semibold">{differenceCents == null ? "N/D" : `${differenceCents > 0 ? "+" : ""}${fmtMoneyDecimal(differenceCents / 100, summary.currency)}`}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">En tránsito</p><p className="font-semibold">{fmtMoneyDecimal(summary.inTransitCents / 100, summary.currency)}</p><p className="text-xs text-muted-foreground">{summary.inTransit} sin vínculo en el mes{summary.priorInTransitCents !== 0 ? ` · meses anteriores ${fmtMoneyDecimal(summary.priorInTransitCents / 100, summary.currency)}` : ""}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Depósitos en tránsito al corte</p><p className="font-semibold">{fmtMoneyDecimal(summary.depositsInTransitCents / 100, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Cheques pendientes al corte</p><p className="font-semibold">{fmtMoneyDecimal(summary.outstandingChecksCents / 100, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Transacciones conciliadas</p><p className="font-semibold">{summary.reconciledCount}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">En conflicto</p><p className="font-semibold">{summary.conflictCount}</p></CardContent></Card>
      </section>

      <Card>
        <CardHeader><CardTitle>Tránsito anterior (estado vigente)</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {priorInTransit.length === 0 ? <p className="text-muted-foreground">No hay partidas anteriores pendientes al estado vigente.</p> : null}
          {priorInTransit.map((transaction) => (
            <div key={transaction.id} className="flex flex-wrap justify-between gap-2 border-b py-2 last:border-0">
              <span>{transaction.date} · {transaction.counterparty ?? transaction.note ?? "Movimiento bancario"}</span>
              <span className="font-mono">{fmtMoneyDecimal((transaction.type === "income" ? 1 : -1) * transaction.amount, summary.currency)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {conflictGroups.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Vínculos bancarios en conflicto</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {conflictGroups.map((group) => (
              <div key={group.transactionId} className="space-y-2 rounded-lg border p-3 text-sm">
                <p className="font-medium">{group.transactionLabel}</p>
                {canEdit ? (
                  <>
                    <p className="text-muted-foreground">Selecciona qué línea conservar vinculada:</p>
                    <form action={resolveConflictAction.submit} className="space-y-2">
                      {group.lines.map((line) => (
                        <label key={line.id} className="flex items-start gap-2 rounded-md border p-2">
                          <input type="radio" name="line_id" value={line.id} required className="mt-1" />
                          <span>
                            {line.postedOn} · Ref: {line.reference ?? "—"}
                            <span className="block text-xs text-muted-foreground">Importación {line.importId.slice(0, 8)}</span>
                          </span>
                        </label>
                      ))}
                      <p role="status" className="text-muted-foreground">
                        Al conservar este vínculo, las demás líneas del grupo volverán a pendiente.
                      </p>
                      <Button type="submit" size="sm" disabled={resolveConflictAction.pending}>
                        {resolveConflictAction.pending ? "Resolviendo…" : "Conservar vínculo seleccionado"}
                      </Button>
                    </form>
                  </>
                ) : (
                  <p role="status" className="text-muted-foreground">
                    Solo lectura: solicita a un usuario con permisos de finanzas que resuelva el conflicto.
                  </p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {canEdit && !isClosed ? (
      <Card>
        <CardHeader><CardTitle>Importar extracto bancario (CSV)</CardTitle></CardHeader>
        <CardContent>
          <form action={importAction.submit} className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="bank_account_id">Cuenta bancaria</Label>
              <select
                id="bank_account_id"
                name="bank_account_id"
                defaultValue={selectedAccountId}
                className="flex h-9 w-full rounded-md border bg-background px-2 text-sm"
                required
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>{acc.name} ({acc.currency})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="date_format">Formato de fecha</Label>
              <select id="date_format" name="date_format" defaultValue="auto" className="flex h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="auto">Automático (DD/MM/AAAA o AAAA-MM-DD)</option>
                <option value="dmy">Día/Mes/Año (DD/MM/AAAA)</option>
                <option value="mdy">Mes/Día/Año (MM/DD/AAAA)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="statement_file">Archivo CSV (fecha, descripcion, referencia, debito, credito)</Label>
              <Input id="statement_file" name="file" type="file" accept=".csv,text/csv" required />
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={importAction.pending || accounts.length === 0}>
                Importar extracto
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Importaciones recientes</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {imports.length === 0 ? <p className="text-muted-foreground">No hay extractos importados para esta cuenta.</p> : null}
          {imports.map((imp) => (
            <div key={imp.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
              <div>
                <p className="font-medium">{imp.fileName} ({imp.totalLines} líneas · {imp.currency})</p>
                <p className="font-mono text-[10px] text-muted-foreground">{imp.fileSha256}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={imp.status === "reversed" ? "destructive" : "outline"}>{STATUS_LABELS[imp.status] ?? imp.status}</Badge>
                {canEdit && !isClosed && imp.status !== "reversed" ? (
                  <form action={reverseAction.submit} className="flex items-center gap-2">
                    <input type="hidden" name="import_id" value={imp.id} />
                    <Input name="reversal_reason" placeholder="Motivo reverso" className="h-8 w-40" required />
                    <Button type="submit" size="sm" variant="outline" disabled={reverseAction.pending}>Revertir</Button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {canEdit && !isClosed && pendingLines.length > 0 && unmatchedTransactions.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Emparejamiento manual (1:1, 1:N o N:1)</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <p className="font-medium">Líneas pendientes ({pendingLines.length})</p>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
                  {pendingLines.map((line) => (
                    <label key={line.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2">
                        <input type="checkbox" checked={selectedLineIds.includes(line.id)} onChange={() => toggleId(selectedLineIds, line.id, setSelectedLineIds)} />
                        {line.postedOn} · {line.description}
                      </span>
                      <span className="font-mono">{fmtMoneyDecimal((line.creditCents > 0 ? line.creditCents : -line.debitCents) / 100, line.currency)}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <p className="font-medium">Movimientos sin conciliar ({unmatchedTransactions.length})</p>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
                  {unmatchedTransactions.map((tx) => (
                    <label key={tx.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2">
                        <input type="checkbox" checked={selectedTxIds.includes(tx.id)} onChange={() => toggleId(selectedTxIds, tx.id, setSelectedTxIds)} />
                        {tx.date} · {tx.counterparty ?? tx.note ?? "Movimiento"}
                      </span>
                      <span className="font-mono">{fmtMoneyDecimal((tx.type === "income" ? tx.amountCents : -tx.amountCents) / 100, summary.currency)}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <form action={matchAction.submit} className="flex flex-wrap items-center justify-between gap-2">
              {selectedLineIds.map((id) => <input key={`l-${id}`} type="hidden" name="line_ids" value={id} />)}
              {selectedTxIds.map((id) => <input key={`t-${id}`} type="hidden" name="transaction_ids" value={id} />)}
              <span className="text-xs text-muted-foreground">
                Líneas: {fmtMoneyDecimal(selectedLinesCents / 100, summary.currency)} · Movimientos: {fmtMoneyDecimal(selectedTxsCents / 100, summary.currency)} · Diferencia: {fmtMoneyDecimal((selectedLinesCents - selectedTxsCents) / 100, summary.currency)}
              </span>
              <Button type="submit" size="sm" disabled={!canManualMatch || matchAction.pending}>
                Conciliar selección
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Movimientos del extracto</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {lines.length === 0 ? <p className="text-muted-foreground">No hay movimientos para el mes seleccionado.</p> : null}
          {lines.map((line) => (
            <div key={line.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{line.postedOn} · {line.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Ref: {line.reference ?? "—"} · Débito: {fmtMoneyDecimal(line.debitCents / 100, line.currency)} · Crédito: {fmtMoneyDecimal(line.creditCents / 100, line.currency)}
                  </p>
                  {line.reviewNote ? <p className="text-xs text-muted-foreground">Nota: {line.reviewNote}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  {line.suggestionStatus === "ambiguous" ? <Badge variant="secondary">Coincidencia ambigua</Badge> : null}
                  {line.suggestionStatus === "unique" ? <Badge variant="default">Sugerencia única</Badge> : null}
                  <Badge variant="outline">{STATUS_LABELS[line.status] ?? line.status}</Badge>
                </div>
              </div>
              {canEdit && !isClosed && (line.status === "matched" || line.status === "discarded") ? (
                <form action={unmatchAction.submit} className="flex items-center gap-2">
                  <input type="hidden" name="line_id" value={line.id} />
                  <Button type="submit" size="sm" variant="outline" disabled={unmatchAction.pending}>Deshacer</Button>
                </form>
              ) : null}
              {canEdit && !isClosed && line.status === "unmatched" ? (
                <div className="flex flex-wrap gap-2">
                  {line.candidates.length > 0 ? (
                    <form action={matchAction.submit} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="line_id" value={line.id} />
                      <select name="transaction_id" className="h-8 rounded-md border bg-background px-2 text-xs" required>
                        {line.candidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.date} · {c.note ?? "Transacción"} · {fmtMoneyDecimal(c.amountCents / 100, line.currency)}
                          </option>
                        ))}
                      </select>
                      <Button type="submit" size="sm" disabled={matchAction.pending}>Conciliar</Button>
                    </form>
                  ) : null}
                  <form action={discardAction.submit} className="flex items-center gap-2">
                    <input type="hidden" name="line_id" value={line.id} />
                    <Input name="review_note" placeholder="Motivo descarte" className="h-8 w-44" required />
                    <Button type="submit" size="sm" variant="outline" disabled={discardAction.pending}>Descartar</Button>
                  </form>
                  {line.debitCents > 0 || line.creditCents > 0 ? (
                    <form action={chargeCreditAction.submit} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="line_id" value={line.id} />
                      <select name="concept_id" className="h-8 rounded-md border bg-background px-2 text-xs" defaultValue="__none">
                        <option value="__none">Sin concepto (pendiente)</option>
                        {concepts
                          .filter((c) => c.direction === "ambos" || c.direction === (line.debitCents > 0 ? "salida" : "entrada"))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.hasAccount ? "" : " (sin cuenta)"}
                            </option>
                          ))}
                      </select>
                      <Input name="ncf" placeholder="NCF (opcional)" className="h-8 w-32" maxLength={30} />
                      <Input name="counterparty" placeholder="Banco / Contraparte" className="h-8 w-36" maxLength={120} />
                      <Button type="submit" size="sm" variant="secondary" disabled={chargeCreditAction.pending}>
                        {line.debitCents > 0 ? "Registrar cargo" : "Registrar crédito"}
                      </Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
      <nav aria-label="Paginación de líneas" className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Página {page} de {totalPages} · {totalLines} líneas del mes</span>
        <span className="flex gap-2">
          {previousHref ? <Button asChild variant="outline" size="sm"><Link href={previousHref}>Anterior</Link></Button> : null}
          {nextHref ? <Button asChild variant="outline" size="sm"><Link href={nextHref}>Siguiente</Link></Button> : null}
        </span>
      </nav>
    </div>
  );
}
