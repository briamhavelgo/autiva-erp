import type { Metadata } from "next";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { logoutAction } from "@/app/login/actions";

export const metadata: Metadata = { title: "Cuenta suspendida | Autiva CRM" };

export default function SuspendedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Cuenta suspendida</CardTitle>
          <CardDescription>Tu cuenta está suspendida o inactiva. Contacta al administrador de tu concesionario.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" className="w-full">Cerrar sesión</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
