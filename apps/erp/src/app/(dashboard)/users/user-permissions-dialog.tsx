"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Checkbox } from "@autiva/ui/components";
import { ShieldCheck } from "lucide-react";
import { FormDialog } from "@/components/form-dialog";
import {
  PERMISSION_MODULES,
  defaultPermissionsForRole,
  permissionsOfModule,
  viewKeyOf,
  type PermissionKey
} from "@/lib/permission-catalog";
import { storedPermissions } from "@/lib/effective-permissions";
import { diffPermissions } from "@/lib/permission-diff";
import { PERMISSION_TEMPLATES } from "@/lib/permission-templates";
import { ROLE_LABELS } from "@/lib/permissions";
import { updateUserPermissionsAction } from "./actions";

export interface UserPermissionsTarget {
  id: string;
  full_name: string;
  role: string;
}

/** Botón «Permisos» de un usuario: abre la matriz módulo × función con lo que da su rol y los ajustes encima. */
export function UserPermissionsDialog({
  user,
  overrides,
  actorPermissions
}: {
  user: UserPermissionsTarget;
  overrides: Record<string, boolean>;
  /** Lo que puede hacer quien edita: no se puede conceder una función que uno mismo no tiene. */
  actorPermissions: readonly string[];
}) {
  const count = Object.keys(overrides).length;
  return (
    <FormDialog
      title={`Permisos de ${user.full_name || "usuario"}`}
      description={`Parte del rol ${ROLE_LABELS[user.role] ?? user.role}. Marca o desmarca funciones para ajustarlo solo a esta persona.`}
      action={updateUserPermissionsAction}
      submitLabel="Guardar permisos"
      hiddenInputs={[{ name: "user_id", value: user.id }]}
      contentClassName="sm:max-w-4xl"
      trigger={
        <Button type="button" size="sm" variant="outline" className="gap-1.5">
          <ShieldCheck className="h-4 w-4" />
          Permisos
          {count > 0 ? <Badge variant="brand" className="ml-0.5 px-1.5 py-0 text-xs font-normal">{count}</Badge> : null}
        </Button>
      }
    >
      <PermissionsMatrix user={user} overrides={overrides} actorPermissions={actorPermissions} />
    </FormDialog>
  );
}

export function PermissionsMatrix({
  user,
  overrides,
  actorPermissions
}: {
  user: UserPermissionsTarget;
  overrides: Record<string, boolean>;
  actorPermissions: readonly string[];
}) {
  const roleDefaults = useMemo(() => defaultPermissionsForRole(user.role), [user.role]);
  const initial = useMemo(() => storedPermissions(user.role, overrides), [user.role, overrides]);
  const actorHas = useMemo(() => new Set(actorPermissions), [actorPermissions]);
  const [checked, setChecked] = useState<ReadonlySet<string>>(initial);

  const changes = useMemo(() => diffPermissions(user.role, checked, overrides), [user.role, checked, overrides]);
  const totalChanges = changes.grants.length + changes.revokes.length + changes.resets.length;
  const finalOverrides =
    Object.keys(overrides).length - changes.resets.length +
    changes.grants.filter((k) => overrides[k] === undefined).length +
    changes.revokes.filter((k) => overrides[k] === undefined).length;

  const toggle = (key: PermissionKey, value: boolean) => {
    setChecked((current) => {
      const next = new Set(current);
      if (value) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {changes.grants.map((k) => <input key={`g-${k}`} type="hidden" name="grant" value={k} />)}
      {changes.revokes.map((k) => <input key={`r-${k}`} type="hidden" name="revoke" value={k} />)}
      {changes.resets.map((k) => <input key={`z-${k}`} type="hidden" name="reset" value={k} />)}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
        <p aria-live="polite">
          {totalChanges === 0
            ? `Sin cambios pendientes. Ajustes actuales sobre el rol: ${Object.keys(overrides).length}.`
            : `${totalChanges} ${totalChanges === 1 ? "cambio pendiente" : "cambios pendientes"}. Quedarán ${finalOverrides} ${finalOverrides === 1 ? "ajuste" : "ajustes"} sobre el rol.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {PERMISSION_TEMPLATES.map((template) => (
            <Button
              key={template.id}
              type="button"
              size="sm"
              variant="outline"
              title={template.description}
              onClick={() => setChecked(new Set<string>(template.permissions))}
            >
              Plantilla: {template.label}
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setChecked(new Set<string>(roleDefaults))}>
            Restablecer al rol
          </Button>
        </div>
      </div>

      {changes.grants.length > 0 ? (
        <p role="note" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          Conceder una función que el rol no incluye funciona en todos los módulos salvo en Usuarios y en las aprobaciones
          que se deciden por rol (autorizar entregas, decidir garantías, aprobar pagos y configurar su política): ahí la
          base de datos sigue exigiendo el rol.
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {PERMISSION_MODULES.map((module) => {
          const viewKey = viewKeyOf(module.value);
          const open = checked.has(viewKey);
          const functions = permissionsOfModule(module.value).filter((def) => def.key !== viewKey);
          return (
            <fieldset key={module.value} className="space-y-2 rounded-md border p-3">
              <legend className="px-1 text-sm font-semibold">{module.label}</legend>
              <PermissionRow
                permissionKey={viewKey}
                label="Acceso al módulo"
                checked={open}
                fromRole={roleDefaults.has(viewKey)}
                disabled={!actorHas.has(viewKey) && !initial.has(viewKey)}
                onChange={toggle}
              />
              {functions.length > 0 ? (
                <div className={open ? "space-y-2 border-l pl-3" : "space-y-2 border-l pl-3 opacity-50"}>
                  {functions.map((def) => (
                    <PermissionRow
                      key={def.key}
                      permissionKey={def.key}
                      label={def.label}
                      checked={checked.has(def.key)}
                      fromRole={roleDefaults.has(def.key)}
                      disabled={!open || (!actorHas.has(def.key) && !initial.has(def.key))}
                      onChange={toggle}
                    />
                  ))}
                </div>
              ) : null}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}

function PermissionRow({
  permissionKey,
  label,
  checked,
  fromRole,
  disabled,
  onChange
}: {
  permissionKey: PermissionKey;
  label: string;
  checked: boolean;
  fromRole: boolean;
  disabled: boolean;
  onChange: (key: PermissionKey, value: boolean) => void;
}) {
  const id = `perm-${permissionKey}`;
  const adjusted = checked !== fromRole;
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange(permissionKey, value === true)}
        className="mt-0.5"
      />
      <label htmlFor={id} className="flex flex-1 flex-wrap items-center gap-x-2 text-sm leading-snug">
        <span>{label}</span>
        {adjusted ? (
          <Badge variant={checked ? "success" : "destructive"} className="px-1.5 py-0 text-[10px] font-normal">
            {checked ? "Concedido" : "Quitado"}
          </Badge>
        ) : fromRole ? (
          <span className="text-xs text-muted-foreground">del rol</span>
        ) : null}
      </label>
    </div>
  );
}
