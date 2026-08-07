import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { AuthForm } from "./form";

export const metadata: Metadata = { title: "Acceso | Autiva" };

export default async function LoginPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (user) {
    const { data: isAdmin } = await supabase.rpc("is_superadmin");
    if (isAdmin) redirect("/admin");
    redirect(process.env.NEXT_PUBLIC_ERP_URL ?? "/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Autiva</CardTitle>
          <CardDescription>ERP + CRM para concesionarios — República Dominicana</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm />
        </CardContent>
        <div className="px-6 pb-6">
          <Link href="/" className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Volver al sitio
          </Link>
        </div>
      </Card>
    </main>
  );
}
