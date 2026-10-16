import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { VerifyCodeForm } from "./form";

export const metadata: Metadata = { title: "Verificar código" };

export default async function VerifyCodePage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Ingresa tu código</CardTitle>
          <CardDescription>
            {email ? (
              <>
                Enviamos un código de 6 dígitos a <strong>{email}</strong>.
              </>
            ) : (
              "Solicita un código para continuar."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>{email ? <VerifyCodeForm email={email} /> : null}</CardContent>
        <div className="px-6 pb-6">
          <Link href="/forgot-password" className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Usar otro correo
          </Link>
        </div>
      </Card>
    </main>
  );
}
