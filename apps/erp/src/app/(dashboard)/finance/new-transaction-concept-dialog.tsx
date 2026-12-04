"use client";

import { useState } from "react";
import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import type { ActionResult } from "@/lib/use-toast-action";
import { createTransactionConceptAction } from "../accounting/concepts/actions";
import type { AccountingAccountOption } from "./finance-forms";
import type { TransactionConceptOption } from "./transaction-concepts";

/** Alta rápida de un concepto de banco, caja o gasto desde el movimiento (`docs/alta-rapida.md`). */
export function NewTransactionConceptDialog({
  open,
  onOpenChange,
  defaultScope,
  defaultDirection,
  accounts,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultScope: "banco" | "caja" | "gasto";
  defaultDirection: "entrada" | "salida";
  accounts: AccountingAccountOption[];
  onCreated: (concept: TransactionConceptOption) => void;
}) {
  const [scope, setScope] = useState(defaultScope);
  const [direction, setDirection] = useState(defaultDirection);

  return (
    <QuickCreateDialog<TransactionConceptOption, ActionResult & { concept?: { id: string; name: string } }>
      open={open}
      onOpenChange={onOpenChange}
      title="Nuevo concepto"
      description="Agrega un concepto al catálogo y selecciónalo para este movimiento."
      submitLabel="Guardar concepto"
      showCancel
      action={createTransactionConceptAction}
      getCreated={(result, submitted) => {
        if (!result.success || !result.concept) return undefined;
        const accountId = String(submitted.get("accountId") ?? "");
        return { ...result.concept, scope, direction, account_id: accountId && accountId !== "__none" ? accountId : null };
      }}
      onCreated={onCreated}
    >
      <div className="grid gap-2">
        <Label htmlFor="new-transaction-concept-name">Nombre *</Label>
        <Input id="new-transaction-concept-name" name="name" minLength={1} maxLength={80} required autoComplete="off" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label>Ámbito</Label>
          <Select name="scope" value={scope} onValueChange={(value) => setScope(value as typeof scope)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="banco">Banco</SelectItem><SelectItem value="caja">Caja</SelectItem><SelectItem value="gasto">Gasto</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label>Sentido</Label>
          <Select name="direction" value={direction} onValueChange={(value) => setDirection(value as typeof direction)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="entrada">Entrada</SelectItem><SelectItem value="salida">Salida</SelectItem></SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label>Cuenta contable (opcional)</Label>
        <Select name="accountId" defaultValue="__none">
          <SelectTrigger><SelectValue placeholder="Sin asiento" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Sin asiento</SelectItem>
            {accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </QuickCreateDialog>
  );
}
