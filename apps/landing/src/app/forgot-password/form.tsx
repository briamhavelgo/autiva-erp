"use client";

import { useActionState } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { requestRecoveryCodeAction, type RecoveryState } from "./actions";

const initialState: RecoveryState = {};

export function ForgotPasswordForm() {
  const [state, submit, pending] = useActionState(requestRecoveryCodeAction, initialState);

  return (
    <form action={submit}>
      <div className="space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="usuario@concesionario.do" required />
        </div>
        {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Enviando…" : "Enviar código"}
        </Button>
      </div>
    </form>
  );
}
