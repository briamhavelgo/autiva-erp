import { redirect } from "next/navigation";
import { getSession } from "@autiva/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { SetupForm } from "./setup-form";
import { Car } from "lucide-react";

export default async function SetupPage() {
  const session = await getSession();
  if (session?.dealer) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4 sm:p-6 md:p-8">
      <Card className="w-full max-w-2xl shadow-lg border-muted">
        <CardHeader className="border-b bg-muted/20 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-sm">
              <Car className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-2xl font-bold">Configura tu Concesionario</CardTitle>
              <CardDescription>Crea tu espacio de trabajo corporativo y personaliza tu marca.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <SetupForm />
        </CardContent>
      </Card>
    </main>
  );
}
