"use client";

import { useState, useTransition, useMemo, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Car,
  Lock,
  Eye,
  EyeOff,
  Check,
  X,
  ShieldCheck,
  ArrowRight,
  Loader2,
  AlertCircle
} from "lucide-react";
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
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { resetPasswordAction } from "./actions";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const errorDesc = searchParams.get("error_description");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isPending, startTransition] = useTransition();
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (errorParam) {
      toast.error(errorDesc || "El enlace de recuperación es inválido o ha expirado.");
    }
  }, [errorParam, errorDesc]);

  // Real-time validations
  const checks = useMemo(() => {
    return {
      minLength: password.length >= 8,
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[^a-zA-Z0-9]/.test(password),
      matches: password.length > 0 && password === confirmPassword
    };
  }, [password, confirmPassword]);

  const allValid = checks.minLength && checks.hasNumber && checks.hasSpecial && checks.matches;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!allValid) {
      toast.error("Por favor cumple con todos los requisitos de seguridad.");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("password", password);
      formData.set("confirmPassword", confirmPassword);

      // Intentar primero con la Server Action
      const res = await resetPasswordAction({}, formData);
      if (res.success) {
        setIsSuccess(true);
        toast.success(res.success);
        return;
      }

      // Si la cookie no sincronizó, intentar con el cliente de navegador
      try {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          toast.error(error.message);
        } else {
          setIsSuccess(true);
          toast.success("Contraseña actualizada exitosamente.");
        }
      } catch {
        toast.error(res.error || "No se pudo actualizar la contraseña.");
      }
    });
  };

  return (
    <div className="w-full max-w-md">
      {errorParam ? (
        <Card className="border-destructive/40 shadow-lg mb-4">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <CardTitle className="text-lg">Enlace Inválido o Expirado</CardTitle>
            </div>
            <CardDescription>
              {errorDesc || "El enlace de correo ya ha sido utilizado o ha vencido. Por favor solicita uno nuevo desde tu perfil."}
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline" className="w-full">
              <Link href="/profile?tab=security">Solicitar nuevo enlace</Link>
            </Button>
          </CardFooter>
        </Card>
      ) : null}

      {isSuccess ? (
        <Card className="border-emerald-500/30 bg-card shadow-lg">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">¡Contraseña Actualizada!</CardTitle>
            <CardDescription>
              Tu nueva contraseña ha sido guardada de forma segura. Ya puedes acceder a todas las funciones de Autiva con tu nueva clave.
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col gap-2 pt-2">
            <Button asChild className="w-full gap-2">
              <Link href="/profile">
                Ir a mi Perfil <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      ) : (
        <Card className="shadow-lg">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2 text-brand">
              <Lock className="h-5 w-5" />
              <CardTitle className="text-xl">Establecer Nueva Contraseña</CardTitle>
            </div>
            <CardDescription>
              Ingresa una contraseña segura para tu cuenta en Autiva.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {/* Password Input */}
              <div className="space-y-2">
                <Label htmlFor="password">Nueva Contraseña</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={isPending}
                    required
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password Input */}
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar Contraseña</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirm ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={isPending}
                    required
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Validation Checklist */}
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-xs">
                <p className="font-medium text-foreground">Requisitos de seguridad:</p>
                <div className="space-y-1.5 text-muted-foreground">
                  <div className="flex items-center gap-2">
                    {checks.minLength ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-muted-foreground/60" />
                    )}
                    <span className={checks.minLength ? "text-foreground font-medium" : ""}>
                      Mínimo 8 caracteres
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {checks.hasNumber ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-muted-foreground/60" />
                    )}
                    <span className={checks.hasNumber ? "text-foreground font-medium" : ""}>
                      Al menos un número (0-9)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {checks.hasSpecial ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-muted-foreground/60" />
                    )}
                    <span className={checks.hasSpecial ? "text-foreground font-medium" : ""}>
                      Al menos un símbolo especial (@$!%*?&)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {checks.matches ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-muted-foreground/60" />
                    )}
                    <span className={checks.matches ? "text-foreground font-medium" : ""}>
                      Las contraseñas coinciden
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>

            <CardFooter className="flex flex-col gap-2 pt-2">
              <Button type="submit" disabled={!allValid || isPending} className="w-full gap-2">
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Guardar nueva contraseña
              </Button>
              <Button asChild variant="ghost" size="sm" className="w-full text-xs">
                <Link href="/profile">Cancelar y volver al perfil</Link>
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      {/* Header Brand */}
      <div className="mb-6 flex items-center gap-2">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-xs">
            <Car className="h-5 w-5" />
          </div>
          <span className="font-display text-xl tracking-wide uppercase">Autiva</span>
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="flex items-center justify-center p-8">
            <Loader2 className="h-8 w-8 animate-spin text-brand" />
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
