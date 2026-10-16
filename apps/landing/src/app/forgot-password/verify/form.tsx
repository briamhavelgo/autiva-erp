"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Button, Input, Label } from "@autiva/ui/components";
import { resendRecoveryCodeAction, verifyRecoveryCodeAction, type RecoveryState } from "../actions";

const RESEND_SECONDS = 60;
const initialState: RecoveryState = {};

export function VerifyCodeForm({ email }: { email: string }) {
  const [state, submit, pending] = useActionState(verifyRecoveryCodeAction, initialState);
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const [resendMessage, setResendMessage] = useState<string | undefined>();
  const [resending, startResend] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const resend = () =>
    startResend(async () => {
      const res = await resendRecoveryCodeAction(email);
      setResendMessage(res.error ?? res.success);
      if (!res.error) setCooldown(RESEND_SECONDS);
    });

  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="email" value={email} />
      <div className="grid gap-2">
        <Label htmlFor="code">Código de verificación</Label>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" required />
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      {resendMessage ? <p className="text-xs text-muted-foreground">{resendMessage}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Verificando…" : "Verificar código"}
      </Button>
      <Button type="button" variant="outline" className="w-full" onClick={resend} disabled={resending || cooldown > 0}>
        {cooldown > 0 ? `Reenviar código en ${cooldown} s` : "Reenviar código"}
      </Button>
    </form>
  );
}
