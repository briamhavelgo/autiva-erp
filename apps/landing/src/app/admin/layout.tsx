import Link from "next/link";
import { Car, LogOut } from "lucide-react";
import { Button } from "@eltanque/ui/components";
import { requireSuperAdmin } from "@/lib/session";
import { logoutAction } from "@/app/login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperAdmin();

  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b bg-card px-4">
        <Link href="/admin" className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-brand text-brand-foreground">
            <Car className="h-4 w-4" />
          </div>
          <p className="text-sm font-semibold">Autiva · Admin</p>
        </Link>
        <form action={logoutAction}>
          <Button type="submit" variant="ghost" size="sm">
            <LogOut className="h-4 w-4" /> Salir
          </Button>
        </form>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
