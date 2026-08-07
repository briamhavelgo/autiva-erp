"use client";

import { useActionState } from "react";
import { Button, Input, Label } from "@eltanque/ui/components";
import { adminLoginAction, type LoginState } from "./actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(adminLoginAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="email" className="text-white/70">Email</Label>
        <Input id="email" name="email" type="email" required placeholder="admin@eltanque.io" className="border-white/15 bg-white/5 text-white placeholder:text-white/30" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password" className="text-white/70">Contraseña</Label>
        <Input id="password" name="password" type="password" required className="border-white/15 bg-white/5 text-white" />
      </div>
      {state.error ? <p className="text-sm font-medium text-red-300">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
