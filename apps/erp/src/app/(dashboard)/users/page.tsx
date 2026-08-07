import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { UserRowActions } from "./user-row-actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Dueño",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Solo lectura"
};

export default async function UsersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: users } = await supabase.from("profiles").select("*").order("created_at");

  const canManage = session.profile.role === "owner" || session.profile.role === "admin";

  return (
    <div>
      <PageHeader title="Usuarios y roles" description="Gestión de usuarios del concesionario (RBAC)" />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Usuario</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(users ?? []).map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <p className="font-medium">{u.full_name || "Sin nombre"}</p>
                <p className="text-xs text-muted-foreground">{u.id.slice(0, 8)}…</p>
              </TableCell>
              <TableCell className="capitalize">{ROLE_LABELS[u.role] ?? u.role}</TableCell>
              <TableCell>
                <Badge variant={u.is_active ? "success" : "destructive"}>{u.is_active ? "Activo" : "Inactivo"}</Badge>
              </TableCell>
              <TableCell>
                <UserRowActions user={u} role={u.role} isActive={u.is_active} canManage={canManage} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
