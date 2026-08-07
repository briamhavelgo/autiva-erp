"use client";

import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { toggleUserActiveAction, updateUserRoleAction } from "./actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ROLES } from "@/lib/permissions";
import { cn } from "@autiva/ui/lib/utils";

export function UserRowActions({
  user,
  role,
  isActive,
  canManage
}: {
  user: { id: string; full_name: string };
  role: string;
  isActive: boolean;
  canManage: boolean;
}) {
  const roleState = useToastAction(updateUserRoleAction);
  const activeState = useToastAction(toggleUserActiveAction);

  if (!canManage) {
    return <span className="text-sm capitalize">{role}</span>;
  }

  return (
    <div className="flex items-center gap-3">
      <form action={roleState.submit} className="flex items-center gap-2">
        <input type="hidden" name="user_id" value={user.id} />
        <Select name="role" defaultValue={role}>
          <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ROLES.map((r) => (
              <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" variant="outline" disabled={roleState.pending}>
          Guardar
        </Button>
      </form>

      <ConfirmDialog
        title={isActive ? "Desactivar usuario" : "Activar usuario"}
        description={`¿Seguro que quieres ${isActive ? "desactivar" : "activar"} a ${user.full_name}?`}
        confirmLabel={isActive ? "Desactivar" : "Activar"}
        destructive={isActive}
        action={activeState.submit}
        hiddenInputs={[
          { name: "user_id", value: user.id },
          { name: "is_active", value: isActive ? "off" : "on" }
        ]}
        trigger={
          <Switch
            checked={isActive}
            className={cn(!isActive && "data-[state=checked]:bg-destructive")}
            aria-label={isActive ? "Desactivar usuario" : "Activar usuario"}
          />
        }
      />
    </div>
  );
}
