import { requireActiveDealer } from "@autiva/auth";
import { redirect } from "next/navigation";
import { canViewModule } from "@/lib/permissions";

// Los conduces usan los permisos del módulo de inventario (mismos roles de lectura y escritura).
export default async function ConducesLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "inventory")) {
    redirect("/");
  }
  return <>{children}</>;
}
