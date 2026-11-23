import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { canViewModule } from "@/lib/permissions";

export default async function AccountingLayout({ children }: { children: ReactNode }) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  return children;
}
