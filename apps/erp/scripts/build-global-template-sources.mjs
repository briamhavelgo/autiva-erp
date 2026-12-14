#!/usr/bin/env node
// Genera apps/erp/src/lib/global-template-sources.generated.ts con el texto de las
// plantillas maestras de docs/plantillas-ventas, para que la carga del catálogo global
// no dependa de leer `docs/` en tiempo de ejecución (Vercel no incluye esa carpeta).
//
// Uso: pnpm --filter @autiva/erp templates:build-sources
// Un test (tests/global-template-sources.test.ts) falla si el archivo generado se desfasa.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sourceDir = path.resolve(here, "../../../docs/plantillas-ventas");
const outputFile = path.resolve(here, "../src/lib/global-template-sources.generated.ts");

const files = (await fs.readdir(sourceDir))
  .filter((name) => name.endsWith(".md") && name.toLowerCase() !== "readme.md")
  .sort();

const entries = [];
for (const name of files) {
  // Fin de línea normalizado a LF: el hash de la versión no debe depender del sistema operativo.
  const content = (await fs.readFile(path.join(sourceDir, name), "utf8")).replace(/\r\n/g, "\n");
  entries.push(`  ${JSON.stringify(name)}: ${JSON.stringify(content)}`);
}

const output = `// @generated por scripts/build-global-template-sources.mjs. No editar a mano.
// Fuente: docs/plantillas-ventas/*.md (${files.length} plantillas).

export const GLOBAL_TEMPLATE_SOURCES: Readonly<Record<string, string>> = {
${entries.join(",\n")}
};
`;

await fs.writeFile(outputFile, output, "utf8");
console.log(`Generadas ${files.length} plantillas en ${path.relative(process.cwd(), outputFile)}`);
