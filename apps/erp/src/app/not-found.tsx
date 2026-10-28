import Link from "next/link";
import { Button } from "@autiva/ui/components";

export default function AppNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand">404</p>
        <h1 className="text-2xl font-semibold">Página no encontrada</h1>
        <p className="text-sm text-muted-foreground">La página o el documento solicitado no existe.</p>
        <Button asChild>
          <Link href="/">Volver al panel</Link>
        </Button>
      </div>
    </main>
  );
}
