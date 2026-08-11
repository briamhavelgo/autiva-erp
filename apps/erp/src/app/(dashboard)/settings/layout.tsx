import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { canViewModule } from "@/lib/permissions";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "settings")) redirect("/");
  return <>{children}</>;
}
