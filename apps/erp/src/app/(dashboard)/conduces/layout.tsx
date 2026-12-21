import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { redirect } from "next/navigation";

// Los conduces usan los permisos del módulo de inventario (mismos roles de lectura y escritura).
export default async function ConducesLayout({ children }: { children: React.ReactNode }) {
  await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) {
    redirect("/");
  }
  return <>{children}</>;
}
