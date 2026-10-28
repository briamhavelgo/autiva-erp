import Link from "next/link";
import { Button } from "@autiva/ui/components";

export default function DashboardNotFound() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">404</p>
        <h1 className="text-2xl font-semibold">Registro no encontrado</h1>
        <p className="text-sm text-muted-foreground">El registro no existe, fue eliminado o no pertenece a este concesionario.</p>
        <Button asChild>
          <Link href="/">Volver al panel</Link>
        </Button>
      </div>
    </main>
  );
}
