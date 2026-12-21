import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { redirect } from "next/navigation";

export default async function PurchasesLayout({ children }: { children: React.ReactNode }) {
  await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("purchases.view")) {
    redirect("/");
  }
  return <>{children}</>;
}
