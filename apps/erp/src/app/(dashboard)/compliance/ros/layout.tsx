import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canUserReviewSuspicions } from "@/lib/compliance-officer-data";

// Los casos de operaciones sospechosas son confidenciales (Norma 02-2018, art. 39): solo los lee el dueño, el administrador
// o el oficial de cumplimiento designado.
export default async function SuspiciousCasesLayout({ children }: { children: ReactNode }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId || !(await canUserReviewSuspicions(createSupabaseAdminClient(), dealerId, session.profile.id, session.profile.role))) notFound();
  return children;
}
