import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, PERMISSION_MODULES, defaultRolesFor } from "@/lib/permission-catalog";

// docs/permisos-granulares.md lista el catálogo completo. Si se añade, renombra o cambia de roles una clave sin
// actualizar el documento, esta prueba falla y dice cuál.
const DOC = path.resolve(__dirname, "../../../docs/permisos-granulares.md");
const doc = readFileSync(DOC, "utf8").replace(/\r\n/g, "\n");

function documentedRows(): Map<string, { label: string; roles: string }> {
  const block = doc.match(/<!-- BEGIN catalogo[^>]*-->([\s\S]*?)<!-- END catalogo -->/);
  if (!block) throw new Error("docs/permisos-granulares.md no tiene el bloque BEGIN/END catalogo");
  const rows = new Map<string, { label: string; roles: string }>();
  for (const m of (block[1] ?? "").matchAll(/^\| `([a-z_]+\.[a-z0-9_]+)` \| (.+?) \| (.+?) \|$/gm)) {
    rows.set(m[1] ?? "", { label: m[2] ?? "", roles: m[3] ?? "" });
  }
  return rows;
}

describe("docs/permisos-granulares.md", () => {
  it("lista exactamente las claves del catálogo, con su etiqueta y roles por defecto", () => {
    const rows = documentedRows();
    expect([...rows.keys()].sort()).toEqual(PERMISSIONS.map((p) => p.key).sort());
    for (const p of PERMISSIONS) {
      expect(rows.get(p.key), p.key).toEqual({ label: p.label, roles: defaultRolesFor(p).join(", ") });
    }
  });

  it("tiene una sección por módulo", () => {
    for (const m of PERMISSION_MODULES) expect(doc).toContain(`### ${m.label} (\`${m.value}\`)`);
  });
});
