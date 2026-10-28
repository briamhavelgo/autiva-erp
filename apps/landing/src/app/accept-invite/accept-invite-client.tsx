"use client";

import Image from "next/image";
import { useState, useTransition, useMemo } from "react";
import {
  Lock,
  Eye,
  EyeOff,
  Check,
  X,
  User,
  Phone,
  Mail,
  Building2,
  ArrowRight,
  Loader2,
  ShieldCheck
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
import { acceptInviteAction } from "./actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Visualizador"
};

interface AcceptInviteClientProps {
  token: string;
  email: string;
  role: string;
  dealerName: string;
  dealerLogo?: string | null;
}

export function AcceptInviteClient({
  token,
  email,
  role,
  dealerName,
  dealerLogo
}: AcceptInviteClientProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isPending, startTransition] = useTransition();

  // Validaciones en tiempo real
  const checks = useMemo(() => {
    return {
      minLength: password.length >= 8,
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[^a-zA-Z0-9]/.test(password),
      matches: password.length > 0 && password === confirmPassword
    };
  }, [password, confirmPassword]);

  const allValid =
    fullName.trim().length >= 2 &&
    checks.minLength &&
    checks.hasNumber &&
    checks.hasSpecial &&
    checks.matches;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!allValid) {
      toast.error("Por favor completa todos los campos y requisitos de seguridad.");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("token", token);
      formData.set("fullName", fullName.trim());
      if (phone.trim()) {
        formData.set("phone", phone.trim());
      }
      formData.set("password", password);
      formData.set("confirmPassword", confirmPassword);

      const res = await acceptInviteAction({}, formData);
      if (res?.error) {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="w-full max-w-lg">
      <Card className="border-border/60 shadow-xl backdrop-blur-xs">
        <CardHeader className="space-y-3 text-center pb-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand ring-8 ring-brand/5">
            {dealerLogo ? (
              <span className="relative block h-10 w-10">
                <Image
                  src={dealerLogo}
                  alt={dealerName}
                  fill
                  sizes="40px"
                  className="rounded-xl object-contain"
                />
              </span>
            ) : (
              <Building2 className="h-7 w-7 text-brand" />
            )}
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-brand/10 text-brand border border-brand/20 mb-1">
              Invitación de Equipo
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight">
              Únete a {dealerName}
            </CardTitle>
            <CardDescription className="text-sm text-muted-foreground">
              Has sido invitado a formar parte del equipo como{" "}
              <span className="font-semibold text-foreground">
                {ROLE_LABELS[role] ?? role}
              </span>
              .
            </CardDescription>
          </div>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-2">
            {/* Email (Read-only) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> Correo Electrónico
              </Label>
              <Input
                value={email}
                disabled
                className="bg-muted/50 cursor-not-allowed font-medium text-foreground text-sm"
              />
            </div>

            {/* Nombre Completo */}
            <div className="space-y-1.5">
              <Label htmlFor="fullName" className="text-xs font-medium flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-muted-foreground" /> Nombre Completo <span className="text-destructive">*</span>
              </Label>
              <Input
                id="fullName"
                type="text"
                placeholder="Ej. Juan Pérez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isPending}
                required
              />
            </div>

            {/* Teléfono opcional */}
            <div className="space-y-1.5">
              <Label htmlFor="phone" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> Teléfono de Contacto (Opcional)
              </Label>
              <Input
                id="phone"
                type="tel"
                placeholder="Ej. 809-555-0123"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={isPending}
              />
            </div>

            {/* Contraseña */}
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-medium flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-muted-foreground" /> Nueva Contraseña <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            {/* Confirmar Contraseña */}
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword" className="text-xs font-medium flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-muted-foreground" /> Confirmar Contraseña <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  type={showConfirm ? "text" : "password"}
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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

            {/* Checklist de Requisitos de Seguridad */}
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-xs">
              <p className="font-medium text-foreground">Requisitos de contraseña:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-muted-foreground">
                <div className="flex items-center gap-2">
                  {checks.minLength ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <X className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                  )}
                  <span className={checks.minLength ? "text-foreground font-medium" : ""}>
                    Mínimo 8 caracteres
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {checks.hasNumber ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <X className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                  )}
                  <span className={checks.hasNumber ? "text-foreground font-medium" : ""}>
                    Al menos un número (0-9)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {checks.hasSpecial ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <X className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                  )}
                  <span className={checks.hasSpecial ? "text-foreground font-medium" : ""}>
                    Al menos un símbolo (@$!%*?&)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {checks.matches ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <X className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                  )}
                  <span className={checks.matches ? "text-foreground font-medium" : ""}>
                    Contraseñas coinciden
                  </span>
                </div>
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex flex-col gap-3 pt-2">
            <Button
              type="submit"
              disabled={!allValid || isPending}
              className="w-full gap-2 h-10 font-medium"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Configurando cuenta...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  Completar Registro e Ingresar
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>

            <p className="text-center text-xs text-muted-foreground">
              Al hacer clic en completar registro, aceptas los términos de servicio y políticas de seguridad de Autiva.
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
