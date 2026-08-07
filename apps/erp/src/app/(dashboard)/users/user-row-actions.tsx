"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@eltanque/ui/components";
import { toggleUserActiveAction, updateUserRoleAction, type ActionResult } from "./actions";

const initial: ActionResult = {};

const ROLES = [
  { value: "owner", label: "Dueño" },
  { value: "admin", label: "Administrador" },
  { value: "manager", label: "Gerente" },
  { value: "sales", label: "Ventas" },
  { value: "finance", label: "Finanzas" },
  { value: "service", label: "Servicio" },
  { value: "mechanic", label: "Mecánico" },
  { value: "viewer", label: "Solo lectura" }
];

export function UserRowActions({ user, role, isActive, canManage }: { user: { id: string; full_name: string }; role: string; isActive: boolean; canManage: boolean }) {
  const roleState = useActionState(updateUserRoleAction, initial);
  const activeState = useActionState(toggleUserActiveAction, initial);

  useEffect(() => {
    if (roleState[0].success) toast.success(roleState[0].success);
    if (roleState[0].error) toast.error(roleState[0].error);
  }, [roleState[0]]);
  useEffect(() => {
    if (activeState[0].success) toast.success(activeState[0].success);
    if (activeState[0].error) toast.error(activeState[0].error);
  }, [activeState[0]]);

  if (!canManage) {
    return <span className="text-sm capitalize">{role}</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <form action={roleState[1]}>
        <input type="hidden" name="user_id" value={user.id} />
        <Select name="role" defaultValue={role}>
          <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            {ROLES.map((r) => (
              <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" variant="ghost" className="ml-1">Guardar</Button>
      </form>
      <form action={activeState[1]}>
        <input type="hidden" name="user_id" value={user.id} />
        <input type="hidden" name="is_active" value={isActive ? "off" : "on"} />
        <Button type="submit" size="sm" variant={isActive ? "outline" : "destructive"} className="ml-1">
          {isActive ? "Desactivar" : "Activar"}
        </Button>
      </form>
    </div>
  );
}
