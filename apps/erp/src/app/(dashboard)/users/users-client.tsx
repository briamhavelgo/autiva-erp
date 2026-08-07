"use client";

import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@autiva/ui/components";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";
import { UserRowActions } from "./user-row-actions";
import { createUserAction } from "./actions";

interface UserRow {
  id: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

const ROLE_VARIANTS: Record<string, "default" | "success" | "warning" | "info" | "brand" | "secondary" | "outline"> = {
  owner: "brand",
  admin: "info",
  manager: "default",
  sales: "secondary",
  finance: "secondary",
  service: "secondary",
  mechanic: "secondary",
  viewer: "outline"
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function UsersClient({ users, canManage }: { users: UserRow[]; canManage: boolean }) {
  const columns: Column<UserRow>[] = [
    {
      key: "name",
      header: "Usuario",
      sortValue: (u) => u.full_name ?? "",
      cell: (u) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-9 w-9">
            <AvatarFallback className="bg-brand-muted text-brand">{initials(u.full_name)}</AvatarFallback>
          </Avatar>
          <div>
            <p className="font-medium">{u.full_name || "Sin nombre"}</p>
            <p className="text-xs text-muted-foreground">{u.id.slice(0, 8)}…</p>
          </div>
        </div>
      )
    },
    {
      key: "role",
      header: "Rol",
      sortValue: (u) => u.role,
      cell: (u) => <StatusBadge value={u.role} labels={ROLE_LABELS} variants={ROLE_VARIANTS} fallback="outline" />
    },
    {
      key: "is_active",
      header: "Estado",
      sortValue: (u) => String(u.is_active),
      cell: (u) => <StatusBadge value={u.is_active ? "Activo" : "Inactivo"} variants={{ Activo: "success", Inactivo: "destructive" }} />
    },
    {
      key: "created_at",
      header: "Creado",
      sortValue: (u) => u.created_at,
      cell: (u) => new Date(u.created_at).toLocaleDateString("es-DO", { dateStyle: "medium" })
    },
    {
      key: "actions",
      header: "Acciones",
      cell: (u) => <UserRowActions user={{ id: u.id, full_name: u.full_name }} role={u.role} isActive={u.is_active} canManage={canManage} />
    }
  ];

  return (
    <DataTable
      data={users}
      columns={columns}
      searchKeys={["full_name", "role"]}
      searchPlaceholder="Buscar por nombre, email o rol…"
      emptyTitle="Sin usuarios"
      emptyDescription="Invita a tu equipo desde el botón de arriba."
      pageSize={10}
      toolbar={
        canManage ? (
          <FormDialog
            title="Nuevo usuario"
            description="Crea una cuenta para un miembro del concesionario."
            action={createUserAction}
            submitLabel="Crear usuario"
            trigger={
              <Button>
                <Plus />
                Nuevo usuario
              </Button>
            }
          >
            <div className="space-y-3">
              <div className="grid gap-2">
                <Label htmlFor="user-name">Nombre completo</Label>
                <Input id="user-name" name="full_name" placeholder="Juan Pérez" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="user-email">Email</Label>
                <Input id="user-email" name="email" type="email" placeholder="juan@dealership.com" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="user-password">Contraseña</Label>
                <Input id="user-password" name="password" type="password" minLength={8} placeholder="Mínimo 8 caracteres" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="user-role">Rol</Label>
                <Select name="role" defaultValue="viewer">
                  <SelectTrigger id="user-role"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </FormDialog>
        ) : null
      }
    />
  );
}
