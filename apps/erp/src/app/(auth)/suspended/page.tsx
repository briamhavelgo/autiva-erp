import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { logoutAction } from "../login/actions";
import { Button } from "@eltanque/ui/components";

export default function SuspendedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl">Cuenta suspendida</CardTitle>
          <CardDescription>
            Tu cuenta está suspendida o inactiva. Contacta al administrador del sistema para más información.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={logoutAction}>
            <Button type="submit" variant="outline" className="w-full">
              Cerrar sesión
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
