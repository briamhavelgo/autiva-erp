"use client";

import { useActionState } from "react";
import { Button, Input, Label, Textarea } from "@eltanque/ui/components";
import { submitDemoRequest, type DemoState } from "./actions";

const initialState: DemoState = {};

export function DemoForm() {
  const [state, action, pending] = useActionState(submitDemoRequest, initialState);

  if (state.success) {
    return (
      <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-8 text-center">
        <p className="text-lg font-bold text-emerald-300">Solicitud recibida</p>
        <p className="mt-2 text-sm text-white/60">{state.success}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="full_name" className="text-white/70">Nombre completo *</Label>
        <Input id="full_name" name="full_name" required placeholder="Ana Rodríguez" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-white/70">Email *</Label>
        <Input id="email" name="email" type="email" required placeholder="ana@concesionario.do" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="phone" className="text-white/70">Teléfono</Label>
          <Input id="phone" name="phone" placeholder="809-555-0100" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="company" className="text-white/70">Concesionario</Label>
          <Input id="company" name="company" placeholder="Autos del Este" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="message" className="text-white/70">¿Qué necesitas?</Label>
        <Textarea id="message" name="message" rows={3} placeholder="Queremos digitalizar inventario, ventas y NCF…" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
      </div>
      {state.error ? <p className="text-sm font-medium text-red-300">{state.error}</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Enviando…" : "Solicitar demo"}
      </Button>
    </form>
  );
}
