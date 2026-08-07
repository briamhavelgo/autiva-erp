import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { UsersClient } from "./users-client";
import { canManageUsers } from "@/lib/permissions";

export default async function UsersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: users } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, created_at")
    .order("created_at");

  return (
    <div>
      <PageHeader title="Usuarios y roles" description="Gestión del equipo del concesionario (RBAC)" />
      <UsersClient users={(users ?? []) as never} canManage={canManageUsers(session.profile.role)} />
    </div>
  );
}
