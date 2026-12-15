"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Settings2 } from "lucide-react";
import { Badge } from "@autiva/ui/components";
import { Button } from "@autiva/ui/components";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@autiva/ui/components";
import { Input } from "@autiva/ui/components";
import { Label } from "@autiva/ui/components";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@autiva/ui/components";
import {
  BANK_CHARGE_TYPES,
  BANK_CHARGE_TYPE_LABELS,
  bankChargeTypeLabel,
} from "@/lib/bank-charges";
import { fmtDate, fmtMoney } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { saveBankChargeTypeAccountsAction } from "../actions";

export type BankChargeListRow = {
  id: string;
  date: string;
  amount: number;
  currency: string;
  bank_account_id: string | null;
  bank_account_name: string;
  bank_charge_type: string | null;
  ncf: string | null;
  counterparty: string | null;
  note: string | null;
  record_status: string;
  linked_transaction_id: string | null;
  linked_document_kind: string | null;
  linked_document_number: string | null;
};

export function BankChargesClient({
  charges,
  accounts,
  accountingAccounts,
  typeAccounts,
  filters,
  canEdit,
}: {
  charges: BankChargeListRow[];
  accounts: { id: string; name: string; currency: string }[];
  accountingAccounts: { id: string; code: string; name: string }[];
  typeAccounts: Record<string, string>;
  filters: { month: string; accountId: string; chargeType: string };
  canEdit: boolean;
}) {
  const router = useRouter();
  const saveAccounts = useToastAction(saveBankChargeTypeAccountsAction);

  const applyFilter = (next: Partial<typeof filters>) => {
    const merged = { ...filters, ...next };
    const params = new URLSearchParams();
    if (merged.month) params.set("month", merged.month);
    if (merged.accountId && merged.accountId !== "all") params.set("account", merged.accountId);
    if (merged.chargeType && merged.chargeType !== "all") params.set("type", merged.chargeType);
    router.push(`/finance/charges?${params.toString()}`);
  };

  const activeCharges = charges.filter((c) => c.record_status !== "voided");
  const totalByType = {
    tax_015: activeCharges
      .filter((c) => c.bank_charge_type === "tax_015")
      .reduce((s, c) => s + c.amount, 0),
    bank_fee: activeCharges
      .filter((c) => c.bank_charge_type === "bank_fee")
      .reduce((s, c) => s + c.amount, 0),
    other_charge: activeCharges
      .filter((c) => c.bank_charge_type === "other_charge" || !c.bank_charge_type)
      .reduce((s, c) => s + c.amount, 0),
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Impuesto 0.15 %
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{fmtMoney(totalByType.tax_015, "DOP")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Comisiones bancarias
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{fmtMoney(totalByType.bank_fee, "DOP")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Otros cargos / sin clasificar
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{fmtMoney(totalByType.other_charge, "DOP")}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="charges-month" className="text-xs">
                Mes
              </Label>
              <Input
                id="charges-month"
                type="month"
                value={filters.month}
                onChange={(e) => applyFilter({ month: e.target.value })}
                className="w-40"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cuenta bancaria</Label>
              <Select
                value={filters.accountId || "all"}
                onValueChange={(v) => applyFilter({ accountId: v })}
              >
                <SelectTrigger className="w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las cuentas</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tipo de cargo</Label>
              <Select
                value={filters.chargeType || "all"}
                onValueChange={(v) => applyFilter({ chargeType: v })}
              >
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los tipos</SelectItem>
                  {BANK_CHARGE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {BANK_CHARGE_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {canEdit ? (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <Settings2 className="mr-1.5 h-4 w-4" />
                  Cuentas contables por tipo
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Cuentas contables por tipo de cargo</DialogTitle>
                </DialogHeader>
                <form action={saveAccounts.submit} className="space-y-3">
                  {BANK_CHARGE_TYPES.map((t) => (
                    <div key={t} className="space-y-1">
                      <Label htmlFor={`acc-${t}`}>{BANK_CHARGE_TYPE_LABELS[t]}</Label>
                      <Select
                        name={`account_${t}`}
                        defaultValue={typeAccounts[t] ?? ""}
                      >
                        <SelectTrigger id={`acc-${t}`}>
                          <SelectValue placeholder="Sin cuenta asignada" />
                        </SelectTrigger>
                        <SelectContent>
                          {accountingAccounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.code} · {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                  <DialogFooter>
                    <Button type="submit" disabled={saveAccounts.pending}>
                      {saveAccounts.pending ? "Guardando..." : "Guardar cuentas"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          ) : null}
        </CardHeader>

        <CardContent>
          {charges.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay cargos bancarios para los filtros seleccionados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Fecha</th>
                    <th className="py-2 pr-3 font-medium">Cuenta</th>
                    <th className="py-2 pr-3 font-medium">Tipo</th>
                    <th className="py-2 pr-3 font-medium">Origen enlazado</th>
                    <th className="py-2 pr-3 font-medium">NCF</th>
                    <th className="py-2 pr-3 text-right font-medium">Importe</th>
                    <th className="py-2 text-right font-medium">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {charges.map((c) => (
                    <tr key={c.id} className={c.record_status === "voided" ? "opacity-50" : ""}>
                      <td className="py-2 pr-3">{fmtDate(c.date)}</td>
                      <td className="py-2 pr-3">{c.bank_account_name}</td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{bankChargeTypeLabel(c.bank_charge_type)}</Badge>
                      </td>
                      <td className="py-2 pr-3">
                        {c.linked_transaction_id ? (
                          <Link
                            href={`/finance/movements/${c.linked_transaction_id}`}
                            className="text-primary underline-offset-4 hover:underline"
                          >
                            {c.linked_document_kind === "check" ? "Cheque" : "Transferencia"}
                            {c.linked_document_number ? ` #${c.linked_document_number}` : ""}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs">{c.ncf ?? "—"}</td>
                      <td className="py-2 pr-3 text-right font-medium">
                        {fmtMoney(c.amount, c.currency)}
                      </td>
                      <td className="py-2 text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/finance/movements/${c.id}`}>Ver</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
