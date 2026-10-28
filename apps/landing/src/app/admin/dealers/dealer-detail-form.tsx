"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { updateDealerAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

export function DealerDetailForm({ dealer }: { dealer: { id: string; name: string; plan: string; status: string; license_exempt: boolean } }) {
  const [state, action, pending] = useActionState(updateDealerAction, initial);

  useEffect(() => {
    if (state.success) toast.success(state.success);
    if (state.error) toast.error(state.error);
  }, [state]);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="dealer_id" value={dealer.id} />
      <div className="grid gap-2">
        <Label htmlFor="name">Nombre del concesionario</Label>
        <Input id="name" name="name" defaultValue={dealer.name} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label>Plan</Label>
          <Select name="plan" defaultValue={dealer.plan}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="starter">Starter — solo ERP</SelectItem>
              <SelectItem value="pro">Pro — ERP + CRM</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label>Estado</Label>
          <Select name="status" defaultValue={dealer.status}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="trial">Prueba</SelectItem>
              <SelectItem value="active">Activo</SelectItem>
              <SelectItem value="suspended">Suspendido</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label>Licencia</Label>
          <Select name="license_exempt" defaultValue={dealer.license_exempt ? "true" : "false"}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="false">Facturable</SelectItem>
              <SelectItem value="true">Exenta de pago (cualquier plan)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        La exención no cambia el plan ni el acceso; solo excluye la licencia del MRR.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Guardando…" : "Guardar cambios"}
      </Button>
    </form>
  );
}
