import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GLOBAL_DOCUMENT_CATALOG } from "@/lib/document-process-rules";
import { GLOBAL_TEMPLATE_SOURCES } from "@/lib/global-template-sources.generated";

const SOURCE_DIR = path.resolve(__dirname, "../../../docs/plantillas-ventas");
const REGENERATE = "Regenera con: pnpm --filter @autiva/erp templates:build-sources";

describe("fuentes de las plantillas globales", () => {
  const markdownFiles = fs
    .readdirSync(SOURCE_DIR)
    .filter((name) => name.endsWith(".md") && name.toLowerCase() !== "readme.md")
    .sort();

  it("el módulo generado trae exactamente las plantillas de docs/plantillas-ventas", () => {
    expect(Object.keys(GLOBAL_TEMPLATE_SOURCES).sort(), REGENERATE).toEqual(markdownFiles);
  });

  it.each(markdownFiles)("%s coincide con su copia generada", (name) => {
    const onDisk = fs.readFileSync(path.join(SOURCE_DIR, name), "utf8").replace(/\r\n/g, "\n");
    expect(GLOBAL_TEMPLATE_SOURCES[name], `${name} cambió. ${REGENERATE}`).toBe(onDisk);
  });

  it("cada plantilla del catálogo con archivo fuente lo tiene en el módulo generado", () => {
    const missing = GLOBAL_DOCUMENT_CATALOG.filter((def) => def.fileName && !(def.fileName in GLOBAL_TEMPLATE_SOURCES)).map(
      (def) => `${def.code} -> ${def.fileName}`
    );
    expect(missing).toEqual([]);
  });

  it("las plantillas generables del catálogo siempre tienen archivo fuente", () => {
    const withoutFile = GLOBAL_DOCUMENT_CATALOG.filter((def) => def.fulfillmentMode === "generable" && !def.fileName).map(
      (def) => def.code
    );
    expect(withoutFile).toEqual([]);
  });
});
