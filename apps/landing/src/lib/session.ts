import { createSupabaseServerClient } from "@autiva/database";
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

/** Obtiene sesión completa de landing para el usuario autenticado (perfil, dealer, sucursal, superadmin). */
export async function getLandingUserSession() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, dealer_id, branch_id, role, is_active, full_name, phone, avatar_url, created_at")
    .eq("id", user.id)
    .maybeSingle();

  let dealer = null;
  if (profile?.dealer_id) {
    const { data: d } = await supabase
      .from("dealers")
      .select("id, name, slug, status, plan, logo_url, theme_color")
      .eq("id", profile.dealer_id)
      .maybeSingle();
    dealer = d;
  }

  let branch = null;
  if (profile?.branch_id) {
    const { data: b } = await supabase
      .from("branches")
      .select("id, name")
      .eq("id", profile.branch_id)
      .maybeSingle();
    branch = b;
  }

  const { data: isSuperadmin } = await supabase.rpc("is_superadmin");

  return {
    user,
    profile,
    dealer,
    branch,
    isSuperadmin: !!isSuperadmin
  };
}
