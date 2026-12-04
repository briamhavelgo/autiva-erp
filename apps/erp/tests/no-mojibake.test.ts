import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Texto UTF-8 leído como Latin-1 (p. ej. «autorización» convertido en «autorizaciÃ³n»).
// Se escribe con escapes para que esta prueba no se detecte a sí misma.
const MOJIBAKE = /Ã[\u0080-¿]|Â[ -¿]|â€|�/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("codificación del código fuente", () => {
  it("no contiene texto con la codificación dañada", () => {
    const srcDir = join(__dirname, "..", "src");
    const offenders = sourceFiles(srcDir).flatMap((file) =>
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .flatMap((line, index) => (MOJIBAKE.test(line) ? [`${file.slice(srcDir.length + 1)}:${index + 1}`] : []))
    );
    expect(offenders).toEqual([]);
  });
});
