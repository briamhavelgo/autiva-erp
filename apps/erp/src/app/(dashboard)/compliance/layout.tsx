import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";

export default async function ComplianceLayout({ children }: { children: ReactNode }) {
  const session = await requireActiveDealer();
  if (!(await getPermissions()).has("compliance.view")) notFound();
  return children;
}
