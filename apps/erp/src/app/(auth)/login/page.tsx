import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Iniciar sesión | Autiva ERP" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Autiva ERP</CardTitle>
          <CardDescription>Plataforma operativa para concesionarios — República Dominicana</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm />
        </CardContent>
      </Card>
    </main>
  );
}
