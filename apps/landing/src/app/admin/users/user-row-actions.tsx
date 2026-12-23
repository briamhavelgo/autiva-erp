"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@autiva/ui/components";
import { USER_ROLE_LABELS, USER_ROLES } from "@/lib/format";
import { assignUserAction, deleteUserAction, resetPasswordAction, setUserActiveAction, toggleSuperadminAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

function useToast(state: AdminActionResult) {
  useEffect(() => {
    if (state.success) toast.success(state.success);
    if (state.error) toast.error(state.error);
  }, [state]);
}

export function UserRowActions({
  user,
  dealers,
  currentUserId
}: {
  user: {
    id: string;
    full_name: string;
    email: string | null;
    is_active: boolean;
    is_superadmin: boolean;
    role: string;
    dealer_id: string | null;
  };
  dealers: { id: string; name: string }[];
  currentUserId: string;
}) {
  const [activeState, activeAction, activePending] = useActionState(setUserActiveAction, initial);
  const [superState, superAction, superPending] = useActionState(toggleSuperadminAction, initial);
  const [resetState, resetAction, resetPending] = useActionState(resetPasswordAction, initial);
  const [assignState, assignAction, assignPending] = useActionState(assignUserAction, initial);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteUserAction, initial);
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useToast(activeState);
  useToast(superState);
  useToast(resetState);
  useToast(assignState);
  useToast(deleteState);

  useEffect(() => {
    if (resetState.success) setOpen(false);
  }, [resetState]);

  useEffect(() => {
    if (deleteState.success || deleteState.error) setDeleteOpen(false);
  }, [deleteState]);

  const isSelf = user.id === currentUserId;
  const deleteBlockedReason = isSelf
    ? "No puedes eliminar tu propia cuenta"
    : user.is_superadmin
      ? "Quita primero el acceso de superadmin"
      : undefined;

  return (
    <div className="flex items-center justify-end gap-2">
      <form action={assignAction} className="flex items-center gap-1.5">
        <input type="hidden" name="user_id" value={user.id} />
        <Select name="dealer_id" defaultValue={user.dealer_id ?? "__none"} disabled={isSelf}>
          <SelectTrigger className="h-8 w-36 text-xs" aria-label={`Dealer de ${user.full_name || user.email || "usuario"}`} disabled={isSelf}><SelectValue placeholder="Dealer" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Sin dealer</SelectItem>
            {dealers.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select name="role" defaultValue={user.role} disabled={isSelf}>
          <SelectTrigger className="h-8 w-28 text-xs" aria-label={`Rol de ${user.full_name || user.email || "usuario"}`} disabled={isSelf}><SelectValue /></SelectTrigger>
          <SelectContent>
            {USER_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {USER_ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" variant="outline" disabled={assignPending || isSelf} title={isSelf ? "No puedes reasignar tu propia cuenta" : undefined}>
          Guardar
        </Button>
      </form>
      <form action={activeAction}>
        <input type="hidden" name="user_id" value={user.id} />
        <input type="hidden" name="active" value={user.is_active ? "off" : "on"} />
        <Button type="submit" size="sm" variant={user.is_active ? "outline" : "default"} disabled={activePending || isSelf} title={isSelf ? "No puedes desactivar tu propia cuenta" : undefined}>
          {user.is_active ? "Desactivar" : "Activar"}
        </Button>
      </form>

      <form action={superAction}>
        <input type="hidden" name="user_id" value={user.id} />
        <input type="hidden" name="active" value={user.is_superadmin ? "off" : "on"} />
        <Button type="submit" size="sm" variant={user.is_superadmin ? "destructive" : "outline"} disabled={superPending || isSelf} title={isSelf ? "No puedes cambiar tu propio acceso" : undefined}>
          {user.is_superadmin ? "Quitar admin" : "Hacer admin"}
        </Button>
      </form>

      <Dialog open={open} onOpenChange={setOpen}>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Resetear clave
        </Button>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restablecer contraseña</DialogTitle>
            <DialogDescription>
              Nueva contraseña para {user.full_name || user.email}. La cambiarás en el próximo inicio de sesión.
            </DialogDescription>
          </DialogHeader>
          <form action={resetAction}>
            <input type="hidden" name="user_id" value={user.id} />
            <div className="grid gap-2 py-2">
              <Label htmlFor={`password-${user.id}`}>Nueva contraseña</Label>
              <Input id={`password-${user.id}`} name="password" type="password" placeholder="Mínimo 8 caracteres" required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={resetPending}>
                {resetPending ? "Guardando…" : "Restablecer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={deletePending || Boolean(deleteBlockedReason)}
          title={deleteBlockedReason}
          onClick={() => setDeleteOpen(true)}
        >
          Eliminar
        </Button>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar usuario</DialogTitle>
            <DialogDescription>
              Vas a eliminar a {user.full_name || user.email}. No se puede deshacer. Si tiene historial registrado
              (caja chica, solicitudes de pago, autorizaciones e-CF…) el sistema no lo permitirá: desactívalo en su lugar.
            </DialogDescription>
          </DialogHeader>
          <form action={deleteAction}>
            <input type="hidden" name="user_id" value={user.id} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="destructive" disabled={deletePending}>
                {deletePending ? "Eliminando…" : "Eliminar usuario"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
