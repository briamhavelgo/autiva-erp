import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { canReviewSuspicions } from "@/lib/permissions";

// Los casos de operaciones sospechosas son confidenciales (Norma 02-2018, art. 39): solo los lee quien ejerce de oficial.
export default async function SuspiciousCasesLayout({ children }: { children: ReactNode }) {
  const session = await requireActiveDealer();
  if (!canReviewSuspicions(session.profile.role)) notFound();
  return children;
}
