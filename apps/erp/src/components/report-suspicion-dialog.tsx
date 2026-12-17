"use client";

import { ShieldAlert } from "lucide-react";
import { Button, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { SUSPICION_SIGNALS } from "@/lib/suspicious-cases";
import { recordSuspicionAction } from "@/app/(dashboard)/compliance/ros/actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Botón de la ficha del cliente para anotar una operación inusual. Solo la lee el oficial de cumplimiento: quien la anota
 * recibe la confirmación y nada más, porque la Norma 02-2018 (art. 39) prohíbe revelar que se examina una operación.
 */
export function ReportSuspicionDialog({ customerId, orders, today }: { customerId: string; orders: Array<{ id: string; orderNo: string }>; today: string }) {
  return (
    <FormDialog
      trigger={
        <Button type="button" variant="outline" size="sm">
          <ShieldAlert />
          Reportar operación inusual
        </Button>
      }
      title="Reportar una operación inusual"
      description="Solo la verá el oficial de cumplimiento, que decide si se reporta a la UAF. No lo comentes con el cliente ni con otras personas (Norma 02-2018, art. 39)."
      action={recordSuspicionAction}
      hiddenInputs={[{ name: "customer_id", value: customerId }]}
      submitLabel="Anotar para el oficial"
      contentClassName="sm:max-w-xl"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="suspicion-date">Fecha de la operación</Label>
          <Input id="suspicion-date" name="operation_on" type="date" max={today} defaultValue={today} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="suspicion-order">Orden de venta (opcional)</Label>
          <select id="suspicion-order" name="sale_order_id" defaultValue="" className={selectClass}>
            <option value="">Ninguna</option>
            {orders.map((order) => <option key={order.id} value={order.id}>{order.orderNo}</option>)}
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="attempted" className="h-4 w-4" />
        La operación se intentó pero no se concretó
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="suspicion-amount">Monto (opcional)</Label>
          <Input id="suspicion-amount" name="amount" inputMode="decimal" placeholder="0.00" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="suspicion-currency">Moneda</Label>
          <select id="suspicion-currency" name="currency" defaultValue="DOP" className={selectClass}>
            <option value="DOP">Pesos (RD$)</option>
            <option value="USD">Dólares (US$)</option>
          </select>
        </div>
      </div>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Señales de alerta (marca las que apliquen)</legend>
        <div className="space-y-1.5 rounded-md border p-3">
          {SUSPICION_SIGNALS.map((signal) => (
            <label key={signal.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="signals" value={signal.key} className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{signal.label} <span className="text-xs text-muted-foreground">({signal.norm})</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="suspicion-description">¿Qué te llamó la atención?</Label>
        <Textarea id="suspicion-description" name="description" rows={4} maxLength={2000} required />
      </div>
    </FormDialog>
  );
}
