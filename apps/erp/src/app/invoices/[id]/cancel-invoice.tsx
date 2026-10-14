"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { CANCELLATION_TYPES } from "@/lib/dgii-608-types";
import { cancelInvoiceAction } from "./actions";

export function CancelInvoiceDialog({ invoiceId, ncf }: { invoiceId: string; ncf: string }) {
  return (
    <FormDialog
      title={`Anular NCF ${ncf}`}
      description="La anulación es fiscal: cancela la CxC y devuelve el vehículo al inventario. Si la venta tiene cobros registrados debes emitir una nota de crédito en su lugar."
      action={cancelInvoiceAction}
      submitLabel="Anular comprobante"
      hiddenInputs={[{ name: "invoice_id", value: invoiceId }]}
      trigger={<Button variant="destructive" size="sm">Anular NCF</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="cancellation-type">Motivo de la anulación *</Label>
          <select id="cancellation-type" name="cancellation_type" defaultValue="4" className="h-9 rounded-md border bg-background px-3 text-sm">
            {CANCELLATION_TYPES.map(([value, label]) => <option key={value} value={value}>{value}. {label}</option>)}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cancellation-notes">Notas</Label>
          <Input id="cancellation-notes" name="notes" maxLength={500} placeholder="Detalle opcional para el expediente" />
        </div>
      </div>
    </FormDialog>
  );
}
