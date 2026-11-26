"use client";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import {
  discardBankLineAction,
  importBankStatementAction,
  matchBankLineAction,
  reverseBankImportAction
} from "./actions";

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

export function BankReconciliationClient({
  accounts,
  selectedAccountId,
  imports,
  lines
}: {
  accounts: BankAccountOption[];
  selectedAccountId: string;
  imports: ImportRow[];
  lines: LineRow[];
}) {
  const importAction = useToastAction(importBankStatementAction);
  const matchAction = useToastAction(matchBankLineAction);
  const discardAction = useToastAction(discardBankLineAction);
  const reverseAction = useToastAction(reverseBankImportAction);

  return (
    <div className="space-y-6">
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
                <Badge variant={imp.status === "reversed" ? "destructive" : "outline"}>{imp.status}</Badge>
                {imp.status !== "reversed" ? (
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
          {lines.length === 0 ? <p className="text-muted-foreground">Sin movimientos para revisar.</p> : null}
          {lines.map((line) => (
            <div key={line.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{line.postedOn} · {line.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Ref: {line.reference ?? "—"} · Débito: {fmtMoney(line.debitCents / 100, line.currency)} · Crédito: {fmtMoney(line.creditCents / 100, line.currency)}
                  </p>
                  {line.reviewNote ? <p className="text-xs text-muted-foreground">Nota: {line.reviewNote}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  {line.suggestionStatus === "ambiguous" ? <Badge variant="secondary">Coincidencia ambigua</Badge> : null}
                  {line.suggestionStatus === "unique" ? <Badge variant="default">Sugerencia única</Badge> : null}
                  <Badge variant="outline">{line.status}</Badge>
                </div>
              </div>
              {line.status === "unmatched" ? (
                <div className="flex flex-wrap gap-2">
                  {line.candidates.length > 0 ? (
                    <form action={matchAction.submit} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="line_id" value={line.id} />
                      <select name="transaction_id" className="h-8 rounded-md border bg-background px-2 text-xs" required>
                        {line.candidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.date} · {c.note ?? "Transacción"} · {fmtMoney(c.amountCents / 100, line.currency)}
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
                </div>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
