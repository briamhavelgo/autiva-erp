import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { ShieldCheck } from "lucide-react";
import { UserRowActions } from "./user-row-actions";
import { CreateUserForm } from "./create-user-form";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  const [{ data: users }, { data: dealers }, { data: owners }] = await Promise.all([
    supabase.rpc("admin_list_users"),
    supabase.from("dealers").select("id, name"),
    supabase.from("profiles").select("dealer_id").eq("role", "owner").neq("dealer_id", null)
  ]);
  const ownerIds = new Set(owners?.map((o) => o.dealer_id));
  const dealerOptions = (dealers ?? []).map((d) => ({ id: d.id, name: d.name, hasOwner: ownerIds.has(d.id) }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Usuarios</h1>
        <p className="text-sm text-muted-foreground">Cuentas de la plataforma: crear, asignar rol y dealer, activación y superadmins.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Crear usuario</CardTitle>
          <CardDescription>
            Si el email ya existe y no tiene dealer, se reasigna a este dealer; si ya tiene dealer, se rechaza.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateUserForm dealers={dealerOptions} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cuentas</CardTitle>
          <CardDescription>Marcar como superadmin requiere que el usuario vuelva a iniciar sesión.</CardDescription>
        </CardHeader>
        <CardContent>
          {!users?.length ? (
            <p className="text-sm text-muted-foreground">Sin usuarios.</p>
          ) : (
            <Table className="min-w-[1080px]" scrollRegionLabel="Tabla de usuarios de la plataforma">
              <TableHeader>
                <TableRow>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Dealer</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Creado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <p className="flex items-center gap-1.5 font-medium">
                        {u.full_name || "Sin nombre"}
                        {u.is_superadmin && <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />}
                      </p>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                    </TableCell>
                    <TableCell>{u.dealer_name ?? "-"}</TableCell>
                    <TableCell className="capitalize">{u.role}</TableCell>
                    <TableCell>
                      <Badge variant={u.is_active ? "success" : "outline"}>{u.is_active ? "Activo" : "Inactivo"}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fmtDate(u.created_at)}</TableCell>
                   <TableCell className="whitespace-nowrap text-right">
                       <UserRowActions user={u} dealers={dealerOptions} currentUserId={authData.user?.id ?? ""} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
