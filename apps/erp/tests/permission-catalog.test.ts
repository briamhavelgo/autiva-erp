import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  PERMISSION_KEYS,
  PERMISSION_MODULES,
  defaultPermissionsForRole,
  defaultRolesFor,
  isPermissionKey,
  permissionsOfModule,
  viewKeyOf,
  type PermissionKey,
  type PermissionModule
} from "@/lib/permission-catalog";
import { resolvePermissions } from "@/lib/effective-permissions";
import {
  ROLES,
  canApprovePayments,
  canConfigurePaymentPolicy,
  canEditModule,
  canManageUsers,
  canViewModule,
  type Module
} from "@/lib/permissions";

const ROLE_VALUES = ROLES.map((r) => r.value);
const sourceOf = (m: PermissionModule): Module => (m === "accounting" ? "finance" : m);
const CORE_MODULES: Module[] = [
  "inventory",
  "purchases",
  "sales",
  "customers",
  "workshop",
  "warehouse",
  "claims",
  "finance",
  "ncf",
  "compliance",
  "branches",
  "users",
  "audit",
  "settings"
];

describe("catálogo de permisos", () => {
  it("no repite claves y cada clave empieza por su módulo", () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    for (const def of PERMISSIONS) expect(def.key.startsWith(`${def.module}.`)).toBe(true);
  });

  it("cada módulo del menú tiene exactamente un permiso view", () => {
    for (const { value } of PERMISSION_MODULES) {
      const views = permissionsOfModule(value).filter((p) => p.key.endsWith(".view"));
      expect(views.map((v) => v.key)).toEqual([`${value}.view`]);
    }
  });

  it("incluye todos los módulos de permissions.ts y Contabilidad", () => {
    const covered = new Set<PermissionModule>(PERMISSION_MODULES.map((m) => m.value));
    for (const m of CORE_MODULES) expect(covered.has(m)).toBe(true);
    expect(covered.has("accounting")).toBe(true);
  });

  it("reconoce solo claves del catálogo", () => {
    expect(isPermissionKey("inventory.create")).toBe(true);
    expect(isPermissionKey("inventory.inventado")).toBe(false);
  });
});

describe("permisos por defecto == comportamiento actual por rol", () => {
  it("view coincide con canViewModule para cada rol y módulo", () => {
    for (const role of ROLE_VALUES) {
      const defaults = defaultPermissionsForRole(role);
      for (const mod of CORE_MODULES) {
        expect(defaults.has(viewKeyOf(mod)), `${role} ${mod}.view`).toBe(canViewModule(role, mod));
      }
      expect(defaults.has("accounting.view"), `${role} accounting.view`).toBe(canViewModule(role, "finance"));
    }
  });

  it("las funciones sin roles propios coinciden con canEditModule", () => {
    for (const def of PERMISSIONS) {
      if (def.key.endsWith(".view") || "roles" in def) continue;
      const source = sourceOf(def.module);
      for (const role of ROLE_VALUES) {
        expect(
          defaultPermissionsForRole(role).has(def.key),
          `${role} ${def.key}`
        ).toBe(canEditModule(role, source));
      }
    }
  });

  it("las funciones con roles propios conservan su regla especial", () => {
    for (const role of ROLE_VALUES) {
      const d = defaultPermissionsForRole(role);
      expect(d.has("finance.approve_payments")).toBe(canApprovePayments(role));
      expect(d.has("finance.configure_payment_policy")).toBe(canConfigurePaymentPolicy(role));
      expect(d.has("ncf.series")).toBe(role === "owner" || role === "admin");
      expect(d.has("inventory.void_exit")).toBe(["owner", "admin", "manager"].includes(role));
      expect(d.has("users.manage")).toBe(canManageUsers(role));
      expect(d.has("users.manage_permissions")).toBe(canManageUsers(role));
    }
  });

  it("las reglas especiales no dan a nadie algo que su módulo no permite", () => {
    for (const def of PERMISSIONS) {
      if (!("roles" in def)) continue;
      const source = sourceOf(def.module);
      for (const role of defaultRolesFor(def)) {
        expect(canEditModule(role, source), `${role} ${def.key}`).toBe(true);
      }
    }
  });

  it("owner tiene todos los permisos por defecto", () => {
    expect(defaultPermissionsForRole("owner").size).toBe(PERMISSION_KEYS.length);
  });

  it("ningún permiso por defecto de un módulo existe sin el view de ese módulo", () => {
    for (const role of ROLE_VALUES) {
      const d = defaultPermissionsForRole(role);
      for (const def of PERMISSIONS) {
        if (d.has(def.key)) expect(d.has(viewKeyOf(def.module)), `${role} ${def.key}`).toBe(true);
      }
    }
  });

  it("rol nulo o desconocido no tiene permisos", () => {
    expect(defaultPermissionsForRole(null).size).toBe(0);
    expect(defaultPermissionsForRole("inventado").size).toBe(0);
  });
});

describe("permisos efectivos", () => {
  const has = (s: Set<PermissionKey>, key: PermissionKey) => s.has(key);

  it("sin ajustes devuelve los valores por defecto del rol", () => {
    for (const role of ROLE_VALUES) {
      expect([...resolvePermissions(role)].sort()).toEqual([...defaultPermissionsForRole(role)].sort());
    }
  });

  it("deja ver inventario sin poder crear vehículo", () => {
    const p = resolvePermissions("sales", { "inventory.create": false });
    expect(has(p, "inventory.view")).toBe(true);
    expect(has(p, "inventory.create")).toBe(false);
    expect(has(p, "inventory.edit")).toBe(true);
  });

  it("concede una función que el rol no tenía", () => {
    expect(has(resolvePermissions("viewer"), "inventory.tracking")).toBe(false);
    const p = resolvePermissions("viewer", { "inventory.tracking": true });
    expect(has(p, "inventory.view")).toBe(true);
    expect(has(p, "inventory.tracking")).toBe(true);
    expect(has(p, "inventory.create")).toBe(false);
  });

  it("quitar view quita todas las funciones del módulo", () => {
    const p = resolvePermissions("sales", { "inventory.view": false });
    for (const def of permissionsOfModule("inventory")) expect(p.has(def.key)).toBe(false);
    expect(has(p, "sales.create")).toBe(true);
  });

  it("conceder una función sin view del módulo no tiene efecto", () => {
    const p = resolvePermissions("service", { "finance.receipts": true });
    expect(has(p, "finance.view")).toBe(false);
    expect(has(p, "finance.receipts")).toBe(false);
  });

  it("conceder view y funciones abre el módulo", () => {
    const p = resolvePermissions("service", { "finance.view": true, "finance.receipts": true });
    expect(has(p, "finance.receipts")).toBe(true);
    expect(has(p, "finance.void_receipts")).toBe(false);
  });

  it("owner no se puede restringir", () => {
    const p = resolvePermissions("owner", { "inventory.view": false, "users.manage": false });
    expect(p.size).toBe(PERMISSION_KEYS.length);
  });

  it("ignora claves desconocidas y roles desconocidos", () => {
    expect(resolvePermissions("sales", { "inventario.crear": true }).size).toBe(defaultPermissionsForRole("sales").size);
    expect(resolvePermissions("inventado", { "inventory.view": true }).size).toBe(0);
    expect(resolvePermissions(null).size).toBe(0);
  });

  it("separa Finanzas de Contabilidad: se puede dar caja chica sin diario", () => {
    const p = resolvePermissions("viewer", {
      "finance.view": true,
      "finance.petty_cash": true,
      "finance.receipts": true,
      "accounting.view": false
    });
    expect(has(p, "finance.petty_cash")).toBe(true);
    expect(has(p, "finance.receipts")).toBe(true);
    for (const def of permissionsOfModule("accounting")) expect(p.has(def.key)).toBe(false);
  });
});
