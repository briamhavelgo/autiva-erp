import Link from "next/link";
import { Car } from "lucide-react";
import { requireSuperAdmin, getLandingUserSession } from "@/lib/session";
import { AdminNav } from "./admin-nav";
import { UserMenu } from "@/components/user-menu";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperAdmin();
  const session = await getLandingUserSession();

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
        <div className="mt-auto flex items-center justify-between border-t p-3">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="truncate">
              <p className="truncate text-xs font-semibold">{session?.profile?.full_name || "SuperAdmin"}</p>
              <p className="truncate text-[10px] text-muted-foreground">{session?.user.email}</p>
            </div>
          </div>
          <UserMenu
            userName={session?.profile?.full_name || "SuperAdmin"}
            userEmail={session?.user.email}
            role={session?.profile?.role}
            dealerName={session?.dealer?.name}
            avatarUrl={session?.profile?.avatar_url}
            isSuperAdmin={session?.isSuperadmin}
          />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
    </div>
  );
}
