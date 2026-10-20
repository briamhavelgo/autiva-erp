"use client";

import { useActionState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { loginAction, type FormState } from "./actions";

const initialState: FormState = {};
const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export function AuthForm() {
  const [state, submit, pending] = useActionState(loginAction, initialState);

  return (
    <form action={submit}>
      <div className="space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="usuario@concesionario.do" required />
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Contraseña</Label>
            <a href={`${LANDING_URL}/forgot-password`} className="text-xs text-muted-foreground transition-colors hover:text-foreground">
              ¿Olvidaste tu contraseña?
            </a>
          </div>
          <Input id="password" name="password" type="password" required />
        </div>
        {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </Button>
      </div>
    </form>
  );
}
