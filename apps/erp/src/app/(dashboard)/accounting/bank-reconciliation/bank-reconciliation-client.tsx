"use client";

import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtMoneyDecimal } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import {
  createBankChargeCreditFromLineAction,
  discardBankLineAction,
  importBankStatementAction,
  matchBankLineAction,
  resolveDuplicateBankStatementMatchAction,
  reverseBankImportAction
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
  summary,
  page,
  totalPages,
  totalLines,
  previousHref,
  nextHref,
  imports,
  lines,
  conflictGroups,
  concepts = [],
  canEdit
}: {
  accounts: BankAccountOption[];
  selectedAccountId: string;
  month: string;
  exportFrom: string;
  exportTo: string;
  summary: {
    closingBookBalance: number;
    currentBookBalance: number;
    statementBalance: number | null;
    inTransit: number;
    reconciledCount: number;
    conflictCount: number;
    currency: string;
  };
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
}) {
  const importAction = useToastAction(importBankStatementAction);
  const chargeCreditAction = useToastAction(createBankChargeCreditFromLineAction);
  const matchAction = useToastAction(matchBankLineAction);
  const discardAction = useToastAction(discardBankLineAction);
  const reverseAction = useToastAction(reverseBankImportAction);
  const resolveConflictAction = useToastAction(resolveDuplicateBankStatementMatchAction);
  const exportUrl = (format: "csv" | "xlsx") =>
    `/api/finance/movements/export?bank_account_id=${encodeURIComponent(selectedAccountId)}&from=${exportFrom}&to=${exportTo}&format=${format}`;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Cuenta y período</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <form method="get" action="/accounting/bank-reconciliation" className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="filter_bank_account_id">Cuenta bancaria</Label>
              <select id="filter_bank_account_id" name="bank_account_id" defaultValue={selectedAccountId}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} ({account.currency})</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="month">Mes</Label><Input id="month" name="month" type="month" defaultValue={month} /></div>
            <div className="flex items-end"><Button type="submit" size="sm">Aplicar</Button></div>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><a href={exportUrl("xlsx")}>Exportar Excel</a></Button>
            <Button asChild size="sm" variant="outline"><a href={exportUrl("csv")}>Exportar CSV</a></Button>
          </div>
        </CardContent>
      </Card>

      <section aria-label="Resumen del mes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Saldo al {exportTo}</p><p className="font-semibold">{fmtMoneyDecimal(summary.closingBookBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Saldo actual</p><p className="font-semibold">{fmtMoneyDecimal(summary.currentBookBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Según extracto</p><p className="font-semibold">{summary.statementBalance == null ? "—" : fmtMoneyDecimal(summary.statementBalance, summary.currency)}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">En tránsito</p><p className="font-semibold">{summary.inTransit}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">Transacciones conciliadas</p><p className="font-semibold">{summary.reconciledCount}</p></CardContent></Card>
        <Card><CardContent className="pt-5"><p className="text-sm text-muted-foreground">En conflicto</p><p className="font-semibold">{summary.conflictCount}</p></CardContent></Card>
      </section>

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

      {canEdit ? (
      <Card>
        <CardHeader><CardTitle>Importar extracto bancario (CSV)</CardTitle></CardHeader>
        <CardContent>
          <form action={importAction.submit} className="grid gap-3 sm:grid-cols-3">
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
                {canEdit && imp.status !== "reversed" ? (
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
              {canEdit && line.status === "unmatched" ? (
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
