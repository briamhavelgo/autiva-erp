import Link from "next/link";
import type { Metadata } from "next";
import { Car, AlertCircle, CheckCircle2, Clock, Ban, HelpCircle, ArrowLeft } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardFooter, Button } from "@autiva/ui/components";
import { createSupabaseServerClient } from "@autiva/database";
import { AcceptInviteClient } from "./accept-invite-client";

export const metadata: Metadata = {
  title: "Aceptar invitación",
  description: "Completa tu perfil y crea tu contraseña para acceder al ERP del concesionario."
};

interface PageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function AcceptInvitePage({ searchParams }: PageProps) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <BrandHeader />
        <Card className="w-full max-w-md border-border/60 shadow-lg text-center">
          <CardHeader className="space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
              <HelpCircle className="h-6 w-6" />
            </div>
            <CardTitle className="text-xl">Enlace Incompleto</CardTitle>
            <CardDescription>
              No se ha proporcionado un token de invitación válido en el enlace. Por favor verifica el link recibido o contacta al administrador de tu concesionario.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Ir a Iniciar Sesión</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: invData, error } = await supabase.rpc("get_invitation_details", {
    p_token: token
  });

  const details = invData as {
    valid?: boolean;
    error_code?: string;
    email?: string;
    role?: string;
    dealer_name?: string;
    dealer_logo?: string | null;
    expires_at?: string;
  } | null;

  if (error || !details || !details.valid) {
    const errorCode = details?.error_code ?? "NOT_FOUND";
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
        <BrandHeader />
        <InvalidInvitationCard errorCode={errorCode} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 py-8">
      <BrandHeader />
      <AcceptInviteClient
        token={token}
        email={details.email ?? ""}
        role={details.role ?? "viewer"}
        dealerName={details.dealer_name ?? "Concesionario"}
        dealerLogo={details.dealer_logo}
      />
    </div>
  );
}

function BrandHeader() {
  return (
    <div className="mb-6 flex items-center gap-2">
      <Link href="/" className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-xs">
          <Car className="h-5 w-5" />
        </div>
        <span className="font-display text-xl tracking-wide uppercase">Autiva</span>
      </Link>
    </div>
  );
}

function InvalidInvitationCard({ errorCode }: { errorCode: string }) {
  if (errorCode === "ALREADY_ACCEPTED") {
    return (
      <Card className="w-full max-w-md border-emerald-500/30 shadow-lg text-center">
        <CardHeader className="space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Invitación Ya Aceptada</CardTitle>
          <CardDescription>
            Esta invitación ya ha sido utilizada y completada con éxito. Puedes acceder directamente a la plataforma con tu correo y contraseña.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild className="w-full gap-2">
            <Link href="/login">
              Iniciar Sesión <ArrowLeft className="h-4 w-4 rotate-180" />
            </Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (errorCode === "EXPIRED") {
    return (
      <Card className="w-full max-w-md border-amber-500/30 shadow-lg text-center">
        <CardHeader className="space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
            <Clock className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Invitación Expirada</CardTitle>
          <CardDescription>
            Este enlace de invitación ha vencido (el plazo de validez es de 7 días). Por favor solicita al administrador de tu concesionario que te reenvíe la invitación.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Volver al Inicio</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (errorCode === "REVOKED") {
    return (
      <Card className="w-full max-w-md border-destructive/30 shadow-lg text-center">
        <CardHeader className="space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <Ban className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Invitación Revocada</CardTitle>
          <CardDescription>
            Esta invitación fue cancelada por el administrador del concesionario. Comunícate con tu equipo para obtener asistencia.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Volver al Inicio</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md border-destructive/30 shadow-lg text-center">
      <CardHeader className="space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertCircle className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">Invitación No Encontrada</CardTitle>
        <CardDescription>
          El enlace de invitación no es válido o ha dejado de existir. Verifica que la URL esté escrita correctamente o solicita un nuevo enlace a tu administrador.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Ir a Iniciar Sesión</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
