import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { AuthForm } from "./form";

export const metadata: Metadata = { title: "Iniciar sesión | Autiva" };

export default async function LoginPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (user) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Autiva ERP</CardTitle>
          <CardDescription>Acceso al sistema de gestión del concesionario</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm />
        </CardContent>
      </Card>
    </main>
  );
}
