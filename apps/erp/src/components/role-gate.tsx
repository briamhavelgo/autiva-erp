import { type ReactNode } from "react";
import { canEditModule, type Module } from "@/lib/permissions";

export function RoleGate({
  role,
  module,
  children
}: {
  role?: string | null;
  module: Module;
  children: ReactNode;
}) {
  if (!canEditModule(role, module)) return null;
  return <>{children}</>;
}
