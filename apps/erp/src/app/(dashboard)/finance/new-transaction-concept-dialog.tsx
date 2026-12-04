"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Input } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { createTransactionConceptAction } from "../accounting/concepts/actions";
import type { AccountingAccountOption } from "./finance-forms";
import type { TransactionConceptOption } from "./transaction-concepts";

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
  const { state, submit, pending } = useToastAction(createTransactionConceptAction);
  const [scope, setScope] = useState(defaultScope);
  const [direction, setDirection] = useState(defaultDirection);
  const submitted = useRef<{ scope: typeof scope; direction: typeof direction; account_id: string | null } | null>(null);
  const onCreatedRef = useRef(onCreated);
  const onOpenChangeRef = useRef(onOpenChange);

  useEffect(() => {
    onCreatedRef.current = onCreated;
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    const concept = (state as typeof state & { concept?: { id: string; name: string } }).concept;
    if (submitted.current && state.success && concept) {
      onCreatedRef.current({ ...concept, ...submitted.current });
      onOpenChangeRef.current(false);
      submitted.current = null;
    }
  }, [state, scope, direction]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nuevo concepto</DialogTitle>
          <DialogDescription>Agrega un concepto al catálogo y selecciónalo para este movimiento.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            const accountId = String(formData.get("accountId") ?? "");
            submitted.current = { scope, direction, account_id: accountId && accountId !== "__none" ? accountId : null };
            startTransition(() => submit(formData));
          }}
        >
          {state.error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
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
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar concepto"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
