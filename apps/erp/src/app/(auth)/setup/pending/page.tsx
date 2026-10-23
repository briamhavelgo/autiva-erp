import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@autiva/auth";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { Clock3 } from "lucide-react";
import { logoutAction } from "../../login/actions";

export const metadata: Metadata = { title: "Configuración pendiente | Autiva ERP" };

export default async function SetupPendingPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.dealer) redirect("/setup");
  if (session.profile.role === "owner") redirect("/setup");
  if (session.dealer.setup_completed_at) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-warning/15 text-warning">
            <Clock3 className="h-5 w-5" />
          </div>
          <CardTitle className="text-2xl">Configuración pendiente</CardTitle>
          <CardDescription>
            El concesionario todavía no completó su configuración inicial. El owner debe terminar el setup fiscal antes de que el equipo pueda usar el ERP.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button asChild className="w-full">
            <a href="/setup/pending">Volver a comprobar</a>
          </Button>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" className="w-full">
              Cerrar sesión
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
