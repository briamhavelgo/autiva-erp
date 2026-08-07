import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { AuthForm } from "./form";

export const metadata: Metadata = { title: "Iniciar sesión | Autiva CRM" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Autiva CRM</CardTitle>
          <CardDescription>Pipeline de ventas para concesionarios — República Dominicana</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm />
        </CardContent>
      </Card>
    </main>
  );
}
