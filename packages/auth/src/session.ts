import { redirect } from "next/navigation";
import { unstable_noStore as noStore } from "next/cache";
import {
  createSupabaseServerClient,
  type UserRole,
  type Database
} from "@autiva/database";
import { can, type Permission } from "./rbac";

export interface SessionUser {
  id: string;
  email: string | null;
  full_name: string;
}

export interface Profile {
  id: string;
  dealer_id: string | null;
  branch_id?: string | null;
  role: UserRole;
  is_active: boolean;
  full_name: string;
  phone?: string | null;
  avatar_url?: string | null;
}

export interface DealerInfo {
  id: string;
  name: string;
  slug: string;
  status: "trial" | "active" | "suspended";
  plan: string;
  logo_url?: string | null;
  theme_color?: string | null;
  setup_completed_at: string | null;
}

export interface Session {
  user: SessionUser;
  profile: Profile;
  dealer: DealerInfo | null;
}

/** Usuario autenticado (JWT validado) + perfil + dealer. */
export async function getSession(): Promise<Session | null> {
  noStore();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, dealer_id, branch_id, role, is_active, full_name, phone, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    return { user: { id: user.id, email: user.email ?? null, full_name: "" }, profile: null as unknown as Profile, dealer: null };
  }

  let dealer: DealerInfo | null = null;
  if (profile.dealer_id) {
    const { data: d } = await supabase
      .from("dealers")
      .select("id, name, slug, status, plan, logo_url, theme_color, setup_completed_at")
      .eq("id", profile.dealer_id)
      .maybeSingle();
    if (d) dealer = d;
  }

  return {
    user: { id: user.id, email: user.email ?? null, full_name: profile.full_name },
    profile,
    dealer
  };
}

export async function currentDealerId(): Promise<string | null> {
  const session = await getSession();
  return session?.profile?.dealer_id ?? null;
}

/** Exige sesión; redirige a /login si no hay. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Exige sesión + rol en la lista (owner/admin implican acceso). */
export async function requireRole(roles: UserRole[]): Promise<Session> {
  const session = await requireSession();
  const role = session.profile.role;
  if (role === "owner" || role === "admin" || roles.includes(role)) return session;
  redirect("/unauthorized");
}

/** Exige sesión + permiso. */
export async function requirePermission(permission: Permission): Promise<Session> {
  const session = await requireSession();
  if (!can(session.profile.role, permission)) redirect("/unauthorized");
  return session;
}

/** Exige dealer activo (no suspendido). */
export async function requireActiveDealer(): Promise<Session> {
  const session = await requireSession();
  if (!session.dealer) redirect("/setup");
  if (session.dealer.status === "suspended") redirect("/suspended");
  if (!session.profile.is_active) redirect("/suspended");
  return session;
}

type AuditAction = "create" | "update" | "delete" | "login" | "status_change" | "ncf" | "custom";

export async function logAudit(input: {
  action: AuditAction;
  entity?: string;
  entityId?: string;
  meta?: Database["public"]["Tables"]["audit_logs"]["Insert"]["meta"];
  dealerId: string;
  actorId?: string | null;
}) {
  const supabase = await createSupabaseServerClient();
  const actorId = input.actorId !== undefined ? input.actorId : (await supabase.auth.getUser()).data.user?.id ?? null;
  await supabase.from("audit_logs").insert({
    dealer_id: input.dealerId,
    actor_id: actorId,
    action: input.action,
    entity: input.entity ?? null,
    entity_id: input.entityId ?? null,
    meta: input.meta ?? null
  });
}
