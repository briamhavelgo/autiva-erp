import Link from "next/link";
import { Car, LogOut } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { requireSuperAdmin } from "@/lib/session";
import { logoutAction } from "@/app/login/actions";
import { AdminNav } from "./admin-nav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperAdmin();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r bg-card">
        <Link href="/admin" className="flex items-center gap-2 border-b px-4 py-3">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-brand text-brand-foreground">
            <Car className="h-4 w-4" />
          </div>
          <p className="text-sm font-semibold">Autiva · Admin</p>
        </Link>
        <AdminNav />
        <div className="mt-auto border-t p-2">
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="sm" className="w-full justify-start">
              <LogOut className="h-4 w-4" /> Salir
            </Button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
    </div>
  );
}
