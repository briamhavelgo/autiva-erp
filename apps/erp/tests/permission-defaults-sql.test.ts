import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, defaultPermissionsForRole } from "@/lib/permission-catalog";
import { ROLES } from "@/lib/permissions";

// La semilla SQL de permisos se genera desde `permission-catalog.ts`. Si alguien edita uno sin el otro, la base de
// datos y la app discreparían sobre quién puede qué. Esta prueba lo detecta antes de que llegue a producción.
const MIGRATION = path.resolve(__dirname, "../../../supabase/migrations/20261218120000_permisos_granulares.sql");
const sql = readFileSync(MIGRATION, "utf8").replace(/\r\n/g, "\n");

function parseCatalog(): Map<string, string> {
  const block = sql.match(/insert into public\.permission_catalog \(permission, module\) values\n([\s\S]*?);\n/);
  if (!block) throw new Error("No se encontró la semilla de permission_catalog");
  const rows = [...(block[1] ?? "").matchAll(/\('([a-z_]+\.[a-z0-9_]+)', '([a-z_]+)'\)/g)];
  return new Map(rows.map((m): [string, string] => [m[1] ?? "", m[2] ?? ""]));
}

function parseDefaults(): Map<string, string[]> {
  const block = sql.match(/-- BEGIN role_permission_defaults seed[\s\S]*?-- END role_permission_defaults seed/);
  if (!block) throw new Error("No se encontró la semilla de role_permission_defaults");
  const byRole = new Map<string, string[]>();
  for (const m of block[0].matchAll(/\('([a-z]+)', array\[([\s\S]*?)\]\)/g)) {
    byRole.set(m[1] ?? "", [...(m[2] ?? "").matchAll(/'([a-z_]+\.[a-z0-9_]+)'/g)].map((k) => k[1] ?? ""));
  }
  return byRole;
}

describe("semilla SQL de permisos == catálogo de la app", () => {
  it("el catálogo SQL tiene las mismas claves y módulos que permission-catalog.ts", () => {
    const fromSql = parseCatalog();
    const fromTs = new Map<string, string>(PERMISSIONS.map((p) => [p.key, p.module]));
    expect([...fromSql.entries()].sort()).toEqual([...fromTs.entries()].sort());
  });

  it("los permisos por defecto de cada rol coinciden", () => {
    const fromSql = parseDefaults();
    expect([...fromSql.keys()].sort()).toEqual(ROLES.map((r) => r.value).sort());
    for (const { value: role } of ROLES) {
      expect([...(fromSql.get(role) ?? [])].sort(), role).toEqual([...defaultPermissionsForRole(role)].sort());
    }
  });
});
