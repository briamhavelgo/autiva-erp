"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { cancelPayableAction, updatePayableAction } from "./actions";

export interface EditablePayable {
  id: string;
  description: string | null;
  amount: number;
  currency: string;
  due_date: string | null;
  supplier_id: string | null;
}

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

/** Corrige una cuenta por pagar manual que todavía no tiene pagos. */
export function EditPayableDialog({ payable, suppliers }: { payable: EditablePayable; suppliers: { id: string; name: string }[] }) {
  const id = payable.id;
  return (
    <FormDialog
      title="Editar cuenta por pagar"
      description="Solo se puede editar mientras no tenga pagos. Una cuenta manual no genera asiento, así que el cambio no mueve la contabilidad."
      action={updatePayableAction}
      submitLabel="Guardar cambios"
      hiddenInputs={[{ name: "payable_id", value: id }]}
      trigger={<Button size="sm" variant="outline">Editar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`edit-payable-description-${id}`}>Descripción *</Label>
          <Input id={`edit-payable-description-${id}`} name="description" defaultValue={payable.description ?? ""} maxLength={300} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`edit-payable-amount-${id}`}>Monto *</Label>
            <Input id={`edit-payable-amount-${id}`} name="amount" type="number" min="0.01" step="0.01" defaultValue={payable.amount.toFixed(2)} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`edit-payable-currency-${id}`}>Moneda</Label>
            <select id={`edit-payable-currency-${id}`} name="currency" defaultValue={payable.currency} className={selectClass}>
              <option value="DOP">DOP</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`edit-payable-due-${id}`}>Vence</Label>
          <Input id={`edit-payable-due-${id}`} name="due_date" type="date" defaultValue={payable.due_date ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`edit-payable-supplier-${id}`}>Proveedor</Label>
          <select id={`edit-payable-supplier-${id}`} name="supplier_id" defaultValue={payable.supplier_id ?? "__none"} className={selectClass}>
            <option value="__none">Ninguno</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </div>
      </div>
    </FormDialog>
  );
}

/** Deja sin efecto una cuenta por pagar manual sin pagos; queda registrada como cancelada. */
export function CancelPayableDialog({ payableId }: { payableId: string }) {
  return (
    <FormDialog
      title="Cancelar cuenta por pagar"
      description="La cuenta deja de contarse como deuda y se conserva como cancelada para auditoría. No se puede reabrir."
      action={cancelPayableAction}
      submitLabel="Cancelar cuenta"
      hiddenInputs={[{ name: "payable_id", value: payableId }]}
      trigger={<Button size="sm" variant="ghost">Cancelar</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`cancel-payable-${payableId}`}>Motivo *</Label>
        <Input id={`cancel-payable-${payableId}`} name="reason" required minLength={5} maxLength={300} autoComplete="off" />
      </div>
    </FormDialog>
  );
}
