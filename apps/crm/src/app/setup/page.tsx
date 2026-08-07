import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { SetupForm } from "./form";

export const metadata: Metadata = { title: "Configurar concesionario | Autiva CRM" };

export default function SetupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Crea tu concesionario</CardTitle>
          <CardDescription>Tu cuenta está lista. Configura tu espacio de trabajo para empezar a captar leads.</CardDescription>
        </CardHeader>
        <CardContent>
          <SetupForm />
        </CardContent>
      </Card>
    </main>
  );
}
