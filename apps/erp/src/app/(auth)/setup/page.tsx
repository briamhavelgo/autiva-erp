import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent } from "@autiva/ui/components";
import { Car } from "lucide-react";
import { logoutAction } from "../login/actions";
import { SetupWizard, type SetupDealerData } from "./setup-form";

export const metadata: Metadata = { title: "Configura tu concesionario | Autiva ERP" };

export default async function SetupPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  if (!session.dealer) {
    return <SetupShell mode="create" />;
  }

  if (session.profile.role !== "owner") redirect("/setup/pending");
  if (session.dealer.setup_completed_at) redirect("/");

  const supabase = await createSupabaseServerClient();
  const { data: dealer } = await supabase
    .from("dealers")
    .select("name, slug, legal_name, issuer_document_type, issuer_document, phone, email, address, logo_url, theme_color")
    .eq("id", session.dealer.id)
    .maybeSingle();
  if (!dealer) notFound();

  const setupDealer: SetupDealerData = {
    ...dealer,
    issuer_document_type: dealer.issuer_document_type === "cedula" ? "cedula" : "rnc"
  };

  return <SetupShell mode="complete" dealer={setupDealer} />;
}

function SetupShell({ mode, dealer }: { mode: "create" | "complete"; dealer?: SetupDealerData }) {
  return (
    <main className="min-h-screen bg-gradient-to-b from-muted/50 via-background to-muted/30 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-sm">
            <Car className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold sm:text-2xl">
              {mode === "create" ? "Configura tu concesionario" : "Completa la configuración"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "create"
                ? "Crea tu espacio de trabajo en 4 pasos."
                : "Tu espacio ya está creado. Completa los datos fiscales para empezar a operar."}
            </p>
          </div>
        </div>

        <Card className="shadow-lg">
          <CardContent className="pt-6">
            <SetupWizard mode={mode} dealer={dealer} />
          </CardContent>
        </Card>

        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-xs text-muted-foreground">
            ¿Necesitas ayuda? Contacta al administrador de tu cuenta.
          </p>
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="sm">Cerrar sesión</Button>
          </form>
        </div>
      </div>
    </main>
  );
}
