import { Card, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Acceso denegado</CardTitle>
          <CardDescription>Tu rol no tiene permisos para esta sección. Contacta al administrador.</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}
