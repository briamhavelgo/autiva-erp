"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { loginAction, type FormState } from "./actions";

const initialState: FormState = {};

export function AuthForm() {
  const [state, submit, pending] = useActionState(loginAction, initialState);

  return (
    <div className="space-y-4">
      <form action={submit}>
        <div className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" placeholder="usuario@concesionario.do" required />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Contraseña</Label>
              <Link href="/forgot-password" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <Input id="password" name="password" type="password" required />
          </div>
          {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Entrando…" : "Entrar"}
          </Button>
        </div>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        ¿No tienes cuenta?{" "}
        <Link href="/contacto" className="font-medium text-foreground underline-offset-4 hover:underline">
          Solicita una demo
        </Link>
        . El alta de concesionarios es por invitación.
      </p>
    </div>
  );
}
