"use client";

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Avatar,
  AvatarFallback,
  Badge,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent
} from "@autiva/ui/components";
import { UserPlus, Mail, Users, Clock, Send } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { HelpLabel } from "@/components/help-label";
import { StatusBadge } from "@/components/status-badge";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";
import { UserRowActions } from "./user-row-actions";
import { UserPermissionsDialog } from "./user-permissions-dialog";
import { InvitationRowActions } from "./invitation-row-actions";
import { inviteUserAction } from "./actions";

interface UserRow {
  id: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  token: string;
  status: string;
  expires_at: string;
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

function formatExpires(dateStr: string) {
  const diff = new Date(dateStr).getTime() - Date.now();
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
  if (days <= 0) return "Vence hoy";
  if (days === 1) return "Vence mañana";
  return `En ${days} días`;
}

export function UsersClient({
  users,
  invitations,
  canManage,
  currentUserId,
  currentUserRole,
  canManagePermissions = false,
  overridesByUser = {},
  actorPermissions = [],
  landingUrl
}: {
  users: UserRow[];
  invitations: InvitationRow[];
  canManage: boolean;
  currentUserId: string;
  currentUserRole?: string;
  canManagePermissions?: boolean;
  overridesByUser?: Record<string, Record<string, boolean>>;
  actorPermissions?: readonly string[];
  landingUrl: string;
}) {
  const userColumns: Column<UserRow>[] = [
    {
      key: "name",
      header: "Usuario",
      sortValue: (u) => u.full_name ?? "",
      cell: (u) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-9 w-9">
            <AvatarFallback className="bg-brand-muted text-brand font-medium">
              {initials(u.full_name || "Usuario")}
            </AvatarFallback>
          </Avatar>
          <div>
            <p className="font-medium text-foreground">{u.full_name || "Sin nombre"}</p>
          </div>
        </div>
      )
    },
    {
      key: "role",
      header: "Rol",
      sortValue: (u) => u.role,
      cell: (u) => {
        const adjusted = Object.keys(overridesByUser[u.id] ?? {}).length;
        return (
          <div className="space-y-0.5">
            <StatusBadge value={u.role} labels={ROLE_LABELS} variants={ROLE_VARIANTS} fallback="outline" />
            {adjusted > 0 ? <p className="text-xs text-muted-foreground">{adjusted} {adjusted === 1 ? "ajuste" : "ajustes"} de permisos</p> : null}
          </div>
        );
      }
    },
    {
      key: "is_active",
      header: "Estado",
      sortValue: (u) => String(u.is_active),
      cell: (u) => <StatusBadge value={u.is_active ? "Activo" : "Inactivo"} variants={{ Activo: "success", Inactivo: "destructive" }} />
    },
    {
      key: "created_at",
      header: "Miembro desde",
      sortValue: (u) => u.created_at,
      cell: (u) => new Date(u.created_at).toLocaleDateString("es-DO", { dateStyle: "medium" })
    },
    ...(canManagePermissions
      ? [{
          key: "permissions",
          header: "Permisos",
          cell: (u: UserRow) => {
            if (u.role === "owner") return <span className="text-sm text-muted-foreground">Todos (owner)</span>;
            if (u.id === currentUserId) return <span className="text-sm text-muted-foreground">No editable (eres tú)</span>;
            if (u.role === "admin" && currentUserRole !== "owner") {
              return <span className="text-sm text-muted-foreground">Solo el owner</span>;
            }
            return (
              <UserPermissionsDialog
                user={{ id: u.id, full_name: u.full_name, role: u.role }}
                overrides={overridesByUser[u.id] ?? {}}
                actorPermissions={actorPermissions}
              />
            );
          }
        }]
      : []),
    ...(canManage
      ? [{
          key: "actions",
          header: "Acciones",
          cell: (u: UserRow) => <UserRowActions user={{ id: u.id, full_name: u.full_name }} role={u.role} isActive={u.is_active} canManage={canManage} currentUserId={currentUserId} />
        }]
      : [])
  ];

  const invitationColumns: Column<InvitationRow>[] = [
    {
      key: "email",
      header: "Invitado",
      sortValue: (i) => i.email,
      cell: (i) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Mail className="h-4 w-4" />
          </div>
          <div>
            <p className="font-medium text-foreground">{i.email}</p>
            <p className="text-xs text-muted-foreground">Invitación pendiente</p>
          </div>
        </div>
      )
    },
    {
      key: "role",
      header: "Rol Asignado",
      sortValue: (i) => i.role,
      cell: (i) => <StatusBadge value={i.role} labels={ROLE_LABELS} variants={ROLE_VARIANTS} fallback="outline" />
    },
    {
      key: "created_at",
      header: "Fecha de Envío",
      sortValue: (i) => i.created_at,
      cell: (i) => new Date(i.created_at).toLocaleDateString("es-DO", { dateStyle: "medium" })
    },
    {
      key: "expires_at",
      header: "Validez",
      sortValue: (i) => i.expires_at,
      cell: (i) => (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 text-amber-500" />
          <span>{formatExpires(i.expires_at)}</span>
        </div>
      )
    },
    {
      key: "actions",
      header: "Acciones",
      cell: (i) => (
        <InvitationRowActions
          invitationId={i.id}
          email={i.email}
          token={i.token}
          landingUrl={landingUrl}
          canManage={canManage}
        />
      )
    }
  ];

  const inviteDialog = canManage ? (
    <FormDialog
      title="Invitar nuevo miembro"
      description="Envía una invitación por correo electrónico para unirse a tu concesionario."
      action={inviteUserAction}
      submitLabel="Enviar invitación"
      trigger={
        <Button className="gap-2">
          <UserPlus className="h-4 w-4" />
          Invitar usuario
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2">
           <HelpLabel htmlFor="user-email" help="Correo electrónico del invitado. Recibirá un enlace seguro para completar su registro y definir su contraseña.">Correo electrónico *</HelpLabel>
          <Input
            id="user-email"
            name="email"
            type="email"
            placeholder="usuario@dealership.com"
            required
            autoFocus
          />
          <p className="text-xs text-muted-foreground">
            El invitado recibirá un enlace seguro para completar su registro y definir su contraseña.
          </p>
        </div>

         <div className="grid gap-2">
           <HelpLabel htmlFor="user-role" help="Rol que tendrá el usuario y que determina los módulos y acciones que puede utilizar.">Rol asignado *</HelpLabel>
          <Select name="role" defaultValue="viewer">
            <SelectTrigger id="user-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.filter((r) => r.value !== "owner").map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </FormDialog>
  ) : null;

  return (
    <Tabs defaultValue="members" className="w-full space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <TabsList className="grid w-full sm:w-auto grid-cols-2">
          <TabsTrigger value="members" className="gap-2">
            <Users className="h-4 w-4" />
            <span>Miembros</span>
            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs font-normal">
              {users.length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="invitations" className="gap-2">
            <Send className="h-4 w-4" />
            <span>Invitaciones</span>
            {invitations.length > 0 && (
              <Badge variant="brand" className="ml-1 px-1.5 py-0 text-xs font-normal">
                {invitations.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <div className="flex items-center gap-2">
          {inviteDialog}
        </div>
      </div>

      <TabsContent value="members" className="m-0 focus-visible:outline-hidden">
        <DataTable
          data={users}
          columns={userColumns}
          searchKeys={["full_name", "role"]}
          searchPlaceholder="Buscar por nombre o rol…"
          emptyTitle="Sin usuarios"
          emptyDescription="Invita a nuevos miembros a tu equipo desde el botón superior."
          pageSize={10}
          tableScrollLabel="Tabla de miembros. Desplázate horizontalmente para consultar todas las columnas."
        />
      </TabsContent>

      <TabsContent value="invitations" className="m-0 focus-visible:outline-hidden">
        <DataTable
          data={invitations}
          columns={invitationColumns}
          searchKeys={["email", "role"]}
          searchPlaceholder="Buscar invitación por correo o rol…"
          emptyTitle="No hay invitaciones pendientes"
          emptyDescription="Todas las invitaciones enviadas han sido aceptadas o no hay invitaciones activas."
          pageSize={10}
          tableScrollLabel="Tabla de invitaciones. Desplázate horizontalmente para consultar todas las columnas."
        />
      </TabsContent>
    </Tabs>
  );
}
