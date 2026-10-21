"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import type { ActionResult } from "@/lib/use-toast-action";
import { updateAlertSettingsAction } from "./actions";

const initial: ActionResult = {};

export function AlertSettingsForm({ settings }: { settings: unknown }) {
  const [state, action, pending] = useActionState(updateAlertSettingsAction, initial);
  const config = (settings && typeof settings === "object" ? settings : {}) as Record<string, unknown>;
  const lowStockThreshold = Number(config.low_stock_threshold ?? 3);
  const agedDays = Number(config.aged_days ?? 60);

  useEffect(() => {
    if (state.success) toast.success(state.success);
    if (state.error) toast.error(state.error);
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Alertas del concesionario</CardTitle>
        <CardDescription>Define cuándo quieres que te avisemos del inventario, en la campana y por correo.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="low_stock_threshold">Stock mínimo disponible</Label>
            <Input
              id="low_stock_threshold"
              name="low_stock_threshold"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              defaultValue={lowStockThreshold}
              required
            />
            <p className="text-xs text-muted-foreground">Te avisamos cuando queden estos vehículos disponibles o menos.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="aged_days">Días sin vender</Label>
            <Input
              id="aged_days"
              name="aged_days"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              defaultValue={agedDays}
              required
            />
            <p className="text-xs text-muted-foreground">Te avisamos de los vehículos disponibles con más días en inventario.</p>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" className="w-full sm:w-auto" disabled={pending}>
              {pending ? "Guardando…" : "Guardar alertas"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
