"use client";

import { Input, Label } from "@autiva/ui/components";
import { QuickCreateDialog } from "@/components/quick-create-dialog";
import type { ActionResult } from "@/lib/use-toast-action";
import { createTransactionConceptAction } from "../accounting/concepts/actions";
import type { AccountingAccountOption } from "./finance-forms";
import type { TransactionConceptOption } from "./transaction-concepts";

const SCOPE_LABELS = { banco: "Banco", caja: "Caja", gasto: "Gasto" } as const;
const DIRECTION_LABELS = { entrada: "Entrada", salida: "Salida" } as const;

/** Alta rápida de un concepto de banco, caja o gasto desde el movimiento (`docs/alta-rapida.md`). */
export function NewTransactionConceptDialog({
  open,
  onOpenChange,
  scope,
  direction,
  accounts: _accounts,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: TransactionConceptOption["scope"];
  direction: TransactionConceptOption["direction"];
  accounts: AccountingAccountOption[];
  onCreated: (concept: TransactionConceptOption) => void;
}) {
  return (
    <QuickCreateDialog<TransactionConceptOption, ActionResult & { concept?: { id: string; name: string } }>
      open={open}
      onOpenChange={onOpenChange}
      title="Nuevo concepto"
      description="Agrega un concepto al catálogo y selecciónalo para este movimiento."
      submitLabel="Guardar concepto"
      showCancel
      action={createTransactionConceptAction}
      getCreated={(result) => {
        if (!result.success || !result.concept) return undefined;
        return { ...result.concept, scope, direction, account_id: null };
      }}
      onCreated={onCreated}
    >
      <div className="grid gap-2">
        <Label htmlFor="new-transaction-concept-name">Nombre *</Label>
        <Input id="new-transaction-concept-name" name="name" minLength={1} maxLength={80} required autoComplete="off" />
      </div>
      {/* Ámbito y sentido salen del movimiento: así el concepto nuevo siempre sirve para el movimiento que lo pidió. */}
      <input type="hidden" name="scope" value={scope} />
      <input type="hidden" name="direction" value={direction} />
      <p className="text-sm">
        Se creará como concepto de <span className="font-medium">{SCOPE_LABELS[scope]}</span> ({DIRECTION_LABELS[direction].toLowerCase()}), igual que este movimiento.
      </p>
      <p className="text-xs text-muted-foreground">
        El concepto nace sin cuenta contable; si necesita contabilización automática, propón la cuenta luego en Contabilidad &rsaquo; Conceptos.
      </p>
    </QuickCreateDialog>
  );
}
