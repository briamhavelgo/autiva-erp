"use client";

import { Button, HelpTooltip, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { toggleUserActiveAction, updateUserRoleAction } from "./actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";
import { cn } from "@autiva/ui/lib/utils";

export function UserRowActions({
  user,
  role,
  isActive,
  canManage,
  currentUserId
}: {
  user: { id: string; full_name: string };
  role: string;
  isActive: boolean;
  canManage: boolean;
  currentUserId: string;
}) {
  const roleState = useToastAction(updateUserRoleAction);
  const activeState = useToastAction(toggleUserActiveAction);

  if (!canManage) {
    return <span className="text-sm text-muted-foreground">{ROLE_LABELS[role] ?? role}</span>;
  }

  const isSelf = user.id === currentUserId;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <form action={roleState.submit} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="user_id" value={user.id} />
        <div className="flex items-center gap-1">
          <HelpTooltip text="Rol que tendrá el usuario. Cada rol determina los módulos y acciones que puede utilizar. Los ajustes de permisos de la persona se conservan al cambiar el rol: revísalos en «Permisos»." />
          <Select name="role" defaultValue={role} disabled={isSelf}>
            <SelectTrigger className="h-8 w-40" aria-label={`Rol de ${user.full_name}`} disabled={isSelf}><SelectValue /></SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={roleState.pending || isSelf} title={isSelf ? "No puedes cambiar tu propio rol" : undefined}>
          Guardar
        </Button>
      </form>

      <ConfirmDialog
        title={isActive ? "Desactivar usuario" : "Activar usuario"}
         description={isSelf ? "No puedes cambiar el estado de tu propia cuenta." : `¿Seguro que quieres ${isActive ? "desactivar" : "activar"} a ${user.full_name}?`}
        confirmLabel={isActive ? "Desactivar" : "Activar"}
        destructive={isActive}
        action={activeState.submit}
        hiddenInputs={[
          { name: "user_id", value: user.id },
          { name: "is_active", value: isActive ? "off" : "on" }
        ]}
        trigger={
          <div className="flex items-center gap-1">
            <HelpTooltip text="Activa o desactiva el acceso del usuario al concesionario sin eliminar su historial." />
             <Switch
               checked={isActive}
               disabled={isSelf}
               className={cn(!isActive && "data-[state=checked]:bg-destructive")}
              aria-label={isActive ? "Desactivar usuario" : "Activar usuario"}
            />
          </div>
        }
      />
    </div>
  );
}
