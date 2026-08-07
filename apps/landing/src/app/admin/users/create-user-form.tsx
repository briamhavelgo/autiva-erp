"use client";

import { useActionState, useState } from "react";
import { Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { USER_ROLE_LABELS, USER_ROLES } from "@/lib/format";
import { createUserAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

export function CreateUserForm({ dealers }: { dealers: { id: string; name: string; hasOwner: boolean }[] }) {
  const [state, action, pending] = useActionState(createUserAction, initial);
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [role, setRole] = useState("viewer");
  const [dealerId, setDealerId] = useState("");

  const isOwner = role === "owner";
  const dealerLocked = isOwner && dealerId && dealers.find((d) => d.id === dealerId)?.hasOwner;

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="usuario@concesionario.do" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Contraseña temporal</Label>
          <Input id="password" name="password" type="password" placeholder="Mínimo 8 caracteres" required />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="full_name">Nombre completo</Label>
          <Input id="full_name" name="full_name" placeholder="Nombre y apellido" required />
        </div>
        <div className="grid gap-2">
          <Label>Rol</Label>
          <Select name="role" value={role} onValueChange={setRole}>
            <SelectTrigger id="role"><SelectValue /></SelectTrigger>
            <SelectContent>
              {USER_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {USER_ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label>
            <Checkbox checked={isSuperadmin} onCheckedChange={(c) => setIsSuperadmin(c === true)} className="mr-2 align-middle" />
            Superadmin de plataforma
          </Label>
          <p className="text-xs text-muted-foreground">No requiere dealer; acceso a todo el sistema.</p>
        </div>
        {!isSuperadmin ? (
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="dealer_id">Dealer</Label>
            <Select
              name="dealer_id"
              value={dealerId}
              onValueChange={setDealerId}
              disabled={!dealers.length}
            >
              <SelectTrigger id="dealer_id"><SelectValue placeholder={dealers.length ? "Seleccionar dealer" : "Sin dealers disponibles"} /></SelectTrigger>
              <SelectContent>
                {dealers.map((d) => (
                  <SelectItem key={d.id} value={d.id} disabled={isOwner && d.hasOwner}>
                    {d.name}
                    {d.hasOwner ? " (ya tiene owner)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isOwner ? (
              <p className="text-xs text-muted-foreground">
                Un dealer solo puede tener un owner; los dealers que ya tienen uno están deshabilitados.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      {state.success ? <p className="text-sm font-medium text-emerald-600">{state.success}</p> : null}
      <Button type="submit" disabled={pending || !!dealerLocked}>
        {pending ? "Creando…" : "Crear usuario"}
      </Button>
    </form>
  );
}
