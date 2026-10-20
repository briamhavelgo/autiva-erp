"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import { Check, KeyRound, Loader2, Mail } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Button,
  Input,
  Label
} from "@autiva/ui/components";
import { toast } from "sonner";
import { PasswordChecklist } from "@/components/password-checklist";
import { passwordChecks } from "@/lib/password-rules";
import { sendPasswordChangeCodeAction, changePasswordWithCodeAction } from "./actions";

const RESEND_SECONDS = 60;

export function PasswordChangeCard({ email }: { email: string | null }) {
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const checks = useMemo(() => passwordChecks(password, confirmPassword), [password, confirmPassword]);
  const allValid =
    /^\d{6}$/.test(code) && checks.minLength && checks.hasNumber && checks.hasSpecial && checks.matches;

  const sendCode = () =>
    startTransition(async () => {
      const res = await sendPasswordChangeCodeAction();
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setCodeSent(true);
      setCooldown(RESEND_SECONDS);
      toast.success(res.success);
    });

  const changePassword = (e: FormEvent) => {
    e.preventDefault();
    if (!allValid) {
      toast.error("Ingresa el código de 6 dígitos y cumple los requisitos de seguridad.");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("code", code);
      formData.set("password", password);
      formData.set("confirmPassword", confirmPassword);

      const res = await changePasswordWithCodeAction({}, formData);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(res.success);
      setCodeSent(false);
      setCode("");
      setPassword("");
      setConfirmPassword("");
      setCooldown(0);
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-brand" />
          <CardTitle className="text-lg">Cambio de Contraseña</CardTitle>
        </div>
        <CardDescription>
          Te enviaremos un código de un solo uso a tu correo para confirmar que eres tú antes de cambiar la contraseña.
        </CardDescription>
      </CardHeader>
      <form onSubmit={changePassword}>
        <CardContent className="space-y-4">
          {codeSent ? (
            <>
              <p className="text-sm text-muted-foreground">
                Enviamos un código a <strong className="text-foreground">{email}</strong>. Es de un solo uso y vence pronto.
              </p>
              <div className="space-y-2">
                <Label htmlFor="password-code">Código de verificación</Label>
                <Input
                  id="password-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  disabled={isPending}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="new-password">Nueva contraseña</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isPending}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirmar contraseña</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={isPending}
                    required
                  />
                </div>
              </div>
              <PasswordChecklist checks={checks} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Primero envía el código a <strong className="text-foreground">{email}</strong>.
            </p>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2 border-t pt-4">
          {codeSent ? (
            <>
              <Button type="submit" disabled={!allValid || isPending} className="gap-2">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Cambiar contraseña
              </Button>
              <Button type="button" variant="outline" onClick={sendCode} disabled={isPending || cooldown > 0}>
                {cooldown > 0 ? `Reenviar código en ${cooldown} s` : "Reenviar código"}
              </Button>
            </>
          ) : (
            <Button type="button" onClick={sendCode} disabled={isPending} className="gap-2">
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              Enviar código al correo
            </Button>
          )}
        </CardFooter>
      </form>
    </Card>
  );
}
