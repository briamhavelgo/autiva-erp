import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, PERMISSION_KEYS, PERMISSION_MODULES } from "@/lib/permission-catalog";

// Una clave mal escrita en `withPermission`, `<Can>` o `has(...)` no falla al compilar si el tipo se ensancha, y en
// ejecución simplemente niega el acceso. Estas pruebas recorren el código y las migraciones y exigen que cada clave
// citada exista en el catálogo.
const ROOT = path.resolve(__dirname, "..");
const REPO = path.resolve(ROOT, "../..");
const MODULES = PERMISSION_MODULES.map((m) => m.value);
const KEY_IN_CALL = new RegExp(
  String.raw`(?:withPermission\(\s*|\.has\(\s*|permission=|useCan\(\s*|can\(\s*|hasPermission\([^,]+,\s*)["{'\x60]*"?(` +
    MODULES.join("|") +
    String.raw`)\.([a-z0-9_]+)"`,
  "g"
);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe("claves de permiso citadas en el código", () => {
  it("toda clave usada en withPermission, has(), Can y useCan existe en el catálogo", () => {
    const known = new Set<string>(PERMISSION_KEYS);
    const unknown: string[] = [];
    let seen = 0;
    for (const file of walk(path.join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(KEY_IN_CALL)) {
        seen += 1;
        const key = `${m[1]}.${m[2]}`;
        if (!known.has(key)) unknown.push(`${path.relative(ROOT, file)}: ${key}`);
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(unknown).toEqual([]);
  });
});

describe("claves de permiso citadas en las migraciones de RLS", () => {
  const MIGRATIONS = path.join(REPO, "supabase/migrations");
  const files = readdirSync(MIGRATIONS).filter((n) => /^\d+_permisos_rls_.*\.sql$/.test(n));
  const sql = files.map((n) => readFileSync(path.join(MIGRATIONS, n), "utf8")).join("\n").replace(/\r\n/g, "\n");

  it("hay migraciones de RLS por permisos (núcleo y fase 2)", () => {
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  it("cada has_permission('...') apunta a una clave del catálogo", () => {
    const known = new Set<string>(PERMISSION_KEYS);
    const used = [...sql.matchAll(/has_permission\(\s*'([a-z_]+\.[a-z0-9_]+)'\s*\)/g)].map((m) => m[1] ?? "");
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((k) => !known.has(k))).toEqual([]);
  });

  it("cada has_module_write('...') apunta a un módulo con funciones de escritura", () => {
    const writable = new Set(PERMISSIONS.filter((p) => !p.key.endsWith(".view")).map((p) => p.module));
    const used = [...sql.matchAll(/has_module_write\(\s*'([a-z_]+)'\s*\)/g)].map((m) => m[1] ?? "");
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((m) => !writable.has(m as never))).toEqual([]);
  });
});
