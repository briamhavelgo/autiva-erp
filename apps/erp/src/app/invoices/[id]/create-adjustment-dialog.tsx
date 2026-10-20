"use client";

import { Button, HelpTooltip, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { createEcfAdjustmentAction } from "./actions";

export function CreateAdjustmentDialog({ invoiceId }: { invoiceId: string }) {
  return (
    <FormDialog
      title="Nueva nota e-CF"
      description="La nota (E34 crédito / E33 débito) se emite contra la factura original y se aplica a la CxC solo cuando la DGII la acepta."
      action={createEcfAdjustmentAction}
      submitLabel="Reservar e-NCF"
      hiddenInputs={[{ name: "invoice_id", value: invoiceId }]}
      trigger={<Button size="sm">Nueva nota</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="adjustment-type">Tipo de nota *</Label>
          <select id="adjustment-type" name="ecf_type" defaultValue="E34" className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="E34">Nota de crédito (E34)</option>
            <option value="E33">Nota de débito (E33)</option>
          </select>
        </div>
        <div className="grid gap-2">
          <div className="flex items-center gap-1">
            <Label htmlFor="modification-code">Código de modificación *</Label>
            <HelpTooltip text="Devolución total: reversa el saldo impago completo (solo nota de crédito). Corrección de texto: cambia datos del comprobante sin mover montos (monto 0). Modificación de monto: ajusta una diferencia puntual." />
          </div>
          <select id="modification-code" name="modification_code" defaultValue="3" className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="1">Devolución total</option>
            <option value="2">Corrección de texto</option>
            <option value="3">Modificación de monto</option>
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="adjustment-amount">Monto sin ITBIS *</Label>
          <Input id="adjustment-amount" name="amount" inputMode="decimal" defaultValue="0" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="adjustment-itbis">ITBIS *</Label>
          <Input id="adjustment-itbis" name="itbis" inputMode="decimal" defaultValue="0" required />
          <p className="text-xs text-muted-foreground">Usa 18% del monto cuando la nota grava ITBIS; deja monto e ITBIS en 0 para una corrección de texto.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="adjustment-reason">Motivo *</Label>
          <Input id="adjustment-reason" name="reason" maxLength={1000} placeholder="Devuelto por error de captura del precio" required />
        </div>
        <p className="text-xs text-muted-foreground">
          La nota de débito (E33) no admite devolución total. La nota de crédito (E34) no puede exceder el saldo impago de la factura. Los montos se expresan en la moneda de la factura.
        </p>
      </div>
    </FormDialog>
  );
}
