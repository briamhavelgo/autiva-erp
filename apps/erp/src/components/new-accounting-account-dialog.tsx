"use client";

import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import { createAccountingAccountAction } from "@/app/(dashboard)/accounting/actions";
import type { ActionResult } from "@/lib/use-toast-action";

export interface QuickAccountingAccount {
  id: string;
  code: string;
  name: string;
}

const ACCOUNT_GROUPS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "asset", label: "Activo" },
  { value: "liability", label: "Pasivo" },
  { value: "equity", label: "Patrimonio" },
  { value: "income", label: "Ingreso" },
  { value: "cost", label: "Costo" },
  { value: "expense", label: "Gasto" },
  { value: "order", label: "De orden" }
];

/**
 * Alta rápida de una cuenta contable imputable desde el formulario que la necesita (alta rápida, `docs/alta-rapida.md`).
 * Nace activa y sin cuenta padre; para ubicarla en el árbol o desactivarla se edita en el catálogo.
 */
export function NewAccountingAccountDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (account: QuickAccountingAccount) => void;
}) {
  return (
    <QuickCreateDialog<QuickAccountingAccount, ActionResult & { account?: QuickAccountingAccount }>
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva cuenta contable"
      description="Se crea como cuenta imputable y activa. Para colocarla bajo una cuenta padre, edítala después en el catálogo."
      submitLabel="Crear cuenta"
      action={createAccountingAccountAction}
      getCreated={(result) => (result.success ? result.account : undefined)}
      onCreated={onCreated}
    >
      <div className="grid grid-cols-[8rem_1fr] gap-3">
        <div className="grid gap-2">
          <Label htmlFor="new-account-code">Código *</Label>
          <Input id="new-account-code" name="code" required maxLength={30} autoComplete="off" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="new-account-name">Nombre *</Label>
          <Input id="new-account-name" name="name" required maxLength={120} autoComplete="off" />
        </div>
      </div>
      <div className="grid gap-2">
        <Label>Grupo *</Label>
        <Select name="group_key" defaultValue="expense">
          <SelectTrigger aria-label="Tipo de cuenta"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ACCOUNT_GROUPS.map((group) => <SelectItem key={group.value} value={group.value}>{group.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </QuickCreateDialog>
  );
}
