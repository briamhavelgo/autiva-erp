import { createSupabaseServerClient } from "@eltanque/database";
import { redirect } from "next/navigation";

/** Exige sesión de superadmin (claim JWT app_metadata.superadmin). */
export async function requireSuperAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isAdmin, error } = await supabase.rpc("is_superadmin");
  if (error || !isAdmin) redirect("/unauthorized");
  return user;
}
