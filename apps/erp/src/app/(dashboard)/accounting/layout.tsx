import type { ReactNode } from "react";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";

export default async function AccountingLayout({ children }: { children: ReactNode }) {
  await requireActiveDealer();
  const permissions = await getPermissions();
  if (!(permissions.has("finance.view") || permissions.has("accounting.view"))) notFound();
  return children;
}
