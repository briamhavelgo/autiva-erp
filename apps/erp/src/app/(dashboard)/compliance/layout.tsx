import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { canViewModule } from "@/lib/permissions";

export default async function ComplianceLayout({ children }: { children: ReactNode }) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "compliance")) notFound();
  return children;
}
