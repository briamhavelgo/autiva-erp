import { requireActiveDealer } from "@autiva/auth";
import { redirect } from "next/navigation";
import { canEditModule, type Module } from "@/lib/permissions";

export async function requireModuleEdit(module: Module) {
  const session = await requireActiveDealer();
  if (!canEditModule(session.profile.role, module)) redirect("/unauthorized");
  return session;
}
