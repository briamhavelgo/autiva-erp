import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { SetupForm } from "./setup-form";

export default function SetupPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Configura tu concesionario</CardTitle>
          <CardDescription>Tu cuenta está lista. Crea el espacio de trabajo para comenzar.</CardDescription>
        </CardHeader>
        <CardContent>
          <SetupForm />
        </CardContent>
      </Card>
    </main>
  );
}
