import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { UsersClient } from "./users-client";
import { getPermissions } from "@/lib/user-permissions";

export default async function UsersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const permissions = await getPermissions();
  const canManage = permissions.has("users.manage");
  const canManagePermissions = permissions.has("users.manage_permissions");

  const [{ data: users }, invitationResult, overrideResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, is_active, created_at")
      .order("created_at"),
    canManage
      ? supabase
          .from("dealer_invitations")
          .select("id, email, role, token, status, expires_at, created_at")
          .eq("status", "pending")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canManagePermissions
      ? supabase.from("profile_permission_overrides").select("profile_id, permission, granted")
      : Promise.resolve({ data: [] as { profile_id: string; permission: string; granted: boolean }[] })
  ]);
  const invitations = invitationResult.data ?? [];
  const overridesByUser: Record<string, Record<string, boolean>> = {};
  for (const row of overrideResult.data ?? []) {
    (overridesByUser[row.profile_id] ??= {})[row.permission] = row.granted;
  }

  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

  return (
    <div className="space-y-6">
      <PageHeader title="Usuarios y roles" description="Gestión del equipo del concesionario y sus permisos" />
      <UsersClient
        users={(users ?? []) as never}
        invitations={(invitations ?? []) as never}
        canManage={canManage}
        currentUserId={session.profile.id}
        currentUserRole={session.profile.role}
        canManagePermissions={canManagePermissions}
        overridesByUser={overridesByUser}
        actorPermissions={[...permissions]}
        landingUrl={landingUrl}
      />
    </div>
  );
}
