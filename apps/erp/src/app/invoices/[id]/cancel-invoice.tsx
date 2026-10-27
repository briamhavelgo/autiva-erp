"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { CANCELLATION_TYPES } from "@/lib/dgii-608-types";
import { cancelInvoiceAction } from "./actions";

export function CancelInvoiceDialog({ invoiceId, ncf }: { invoiceId: string; ncf: string }) {
  const isEcf = ncf.startsWith("E");
  const hiddenInputs = isEcf
    ? [{ name: "invoice_id", value: invoiceId }, { name: "cancellation_type", value: "4" }]
    : [{ name: "invoice_id", value: invoiceId }];

  return (
    <FormDialog
      title={`${isEcf ? "Anular e-NCF" : "Anular NCF"} ${ncf}`}
      description={isEcf
        ? "Se enviara una solicitud ANECF a DGII. Si el resultado no confirma la anulacion, la factura quedara bloqueada para revision."
        : "La anulacion cancela la CxC y devuelve el vehiculo al inventario. Si la venta tiene cobros registrados debes emitir una nota de credito."}
      action={cancelInvoiceAction}
      submitLabel={isEcf ? "Enviar ANECF y anular" : "Anular comprobante"}
      hiddenInputs={hiddenInputs}
      trigger={<Button variant="destructive" size="sm">{isEcf ? "Anular e-NCF" : "Anular NCF"}</Button>}
    >
      {isEcf ? (
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label htmlFor="cancellation-notes">Motivo interno de la anulacion *</Label>
            <Input id="cancellation-notes" name="notes" required minLength={5} maxLength={500} placeholder="Describe por que se anula este comprobante" />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" type="checkbox" name="ecf_not_sent_confirmed" required />
            <span>Confirmo que este e-CF no se envio a DGII ni se entrego al receptor.</span>
          </label>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label htmlFor="cancellation-type">Motivo de la anulacion *</Label>
            <select id="cancellation-type" name="cancellation_type" defaultValue="4" className="h-9 rounded-md border bg-background px-3 text-sm">
              {CANCELLATION_TYPES.map(([value, label]) => <option key={value} value={value}>{value}. {label}</option>)}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cancellation-notes">Notas</Label>
            <Input id="cancellation-notes" name="notes" maxLength={500} placeholder="Detalle opcional para el expediente" />
          </div>
        </div>
      )}
    </FormDialog>
  );
}
