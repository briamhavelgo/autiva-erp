import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { UsersClient } from "./users-client";
import { canManageUsers } from "@/lib/permissions";

export default async function UsersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const canManage = canManageUsers(session.profile.role);

  const [{ data: users }, invitationResult] = await Promise.all([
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
      : Promise.resolve({ data: [] })
  ]);
  const invitations = invitationResult.data ?? [];

  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

  return (
    <div className="space-y-6">
      <PageHeader title="Usuarios y roles" description="Gestión del equipo del concesionario y sus permisos" />
      <UsersClient
        users={(users ?? []) as never}
        invitations={(invitations ?? []) as never}
        canManage={canManage}
        currentUserId={session.profile.id}
        landingUrl={landingUrl}
      />
    </div>
  );
}
