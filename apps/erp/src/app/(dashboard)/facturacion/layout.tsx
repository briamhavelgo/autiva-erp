import { requireActiveDealer } from "@autiva/auth";
import { redirect } from "next/navigation";
import { canViewModule } from "@/lib/permissions";

export default async function FacturacionLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "ncf")) {
    redirect("/");
  }
  return <>{children}</>;
}
