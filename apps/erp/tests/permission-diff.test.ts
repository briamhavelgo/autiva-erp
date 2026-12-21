import { describe, expect, it } from "vitest";
import { PERMISSIONS, isPermissionKey, defaultPermissionsForRole } from "@/lib/permission-catalog";
import { resolvePermissions, storedPermissions } from "@/lib/effective-permissions";
import { diffPermissions } from "@/lib/permission-diff";
import { PERMISSION_TEMPLATES } from "@/lib/permission-templates";

describe("diffPermissions", () => {
  it("sin tocar nada no hay cambios", () => {
    const desired = storedPermissions("manager", { "inventory.create": false });
    expect(diffPermissions("manager", desired, { "inventory.create": false })).toEqual({ grants: [], revokes: [], resets: [] });
  });

  it("quitar una función que da el rol es una revocación, y conceder una que no da es una concesión", () => {
    const desired = new Set(defaultPermissionsForRole("sales") as Set<string>);
    desired.delete("sales.cancel");
    desired.add("finance.view");
    const changes = diffPermissions("sales", desired, {});
    expect(changes.revokes).toContain("sales.cancel");
    expect(changes.grants).toContain("finance.view");
    expect(changes.resets).toEqual([]);
  });

  it("volver a lo que da el rol borra el ajuste en vez de guardar uno igual", () => {
    const desired = new Set(defaultPermissionsForRole("sales") as Set<string>);
    const changes = diffPermissions("sales", desired, { "sales.cancel": false, "finance.view": true });
    expect(changes.resets.sort()).toEqual(["finance.view", "sales.cancel"]);
    expect(changes.grants).toEqual([]);
    expect(changes.revokes).toEqual([]);
  });

  it("no reenvía un ajuste que ya está guardado", () => {
    const desired = storedPermissions("sales", { "finance.view": true });
    expect(diffPermissions("sales", desired, { "finance.view": true })).toEqual({ grants: [], revokes: [], resets: [] });
  });

  it("al cerrar un módulo solo se revoca su acceso y se conservan sus funciones", () => {
    const desired = new Set(defaultPermissionsForRole("finance") as Set<string>);
    desired.delete("finance.view");
    const changes = diffPermissions("finance", desired, {});
    expect(changes.revokes).toEqual(["finance.view"]);
    // Las funciones siguen guardadas, pero sin acceso al módulo no rigen.
    const effective = resolvePermissions("finance", { "finance.view": false });
    expect(effective.has("finance.receipts")).toBe(false);
    expect(storedPermissions("finance", { "finance.view": false }).has("finance.receipts")).toBe(true);
  });
});

describe("plantillas de permisos", () => {
  it.each(PERMISSION_TEMPLATES.map((t) => [t.id, t] as const))("%s solo usa claves del catálogo y abre los módulos de sus funciones", (_id, template) => {
    for (const key of template.permissions) expect(isPermissionKey(key)).toBe(true);
    const keys = new Set<string>(template.permissions);
    for (const def of PERMISSIONS) {
      if (def.key.endsWith(".view") || !keys.has(def.key)) continue;
      expect(keys.has(`${def.module}.view`), `${def.key} sin ${def.module}.view`).toBe(true);
    }
  });

  it("la plantilla de administrativa de operaciones no incluye contabilidad ni crear o comprar vehículos", () => {
    const keys = new Set<string>(PERMISSION_TEMPLATES.find((t) => t.id === "administrativa-operaciones")?.permissions ?? []);
    expect(keys.size).toBeGreaterThan(0);
    for (const key of keys) expect(key.startsWith("accounting.") || key.startsWith("purchases.")).toBe(false);
    for (const forbidden of ["inventory.create", "inventory.edit", "inventory.price", "inventory.costs"]) expect(keys.has(forbidden)).toBe(false);
    expect(keys.has("inventory.view")).toBe(true);
    expect(keys.has("inventory.tracking")).toBe(true);
    expect(keys.has("sales.confirm")).toBe(false);
  });
});
