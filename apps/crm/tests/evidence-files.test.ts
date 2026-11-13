import { describe, expect, it } from "vitest";
import { evidenceStoragePath, safeEvidenceFileName, validateEvidenceFile, validateEvidenceFileMetadata } from "../src/lib/evidence-files";

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]);

describe("validateEvidenceFile", () => {
  it("valida metadatos para preparar carga directa hasta 10 MB", () => {
    expect(validateEvidenceFileMetadata({ name: "acta.pdf", type: "application/pdf", size: 10 * 1024 * 1024 })).toBeNull();
    expect(validateEvidenceFileMetadata({ name: "acta.pdf", type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
  });

  it("acepta un PDF con firma válida", () => {
    expect(validateEvidenceFile({ name: "acta.pdf", type: "application/pdf", size: pdf.length, bytes: pdf })).toBeNull();
  });
  it("rechaza un PDF que no lo es", () => {
    expect(validateEvidenceFile({ name: "falso.pdf", type: "application/pdf", size: 6, bytes: png })).toMatch(/PDF/);
  });
  it("rechaza tipos no permitidos y archivos vacíos o enormes", () => {
    expect(validateEvidenceFile({ name: "a.docx", type: "application/msword", size: 5, bytes: pdf })).toMatch(/PDF, JPEG/);
    expect(validateEvidenceFile({ name: "a.pdf", type: "application/pdf", size: 0, bytes: pdf })).toMatch(/vacío/);
    expect(validateEvidenceFile({ name: "a.pdf", type: "application/pdf", size: 11 * 1024 * 1024, bytes: pdf })).toMatch(/10 MB/);
  });
  it("valida la firma de PNG y WEBP", () => {
    expect(validateEvidenceFile({ name: "a.png", type: "image/png", size: 6, bytes: png })).toBeNull();
    expect(validateEvidenceFile({ name: "a.webp", type: "image/webp", size: 12, bytes: new Uint8Array(12) })).toMatch(/WEBP/);
  });
});

describe("safeEvidenceFileName y evidenceStoragePath", () => {
  it("quita rutas, acentos y caracteres raros", () => {
    expect(safeEvidenceFileName("..\..\Acta de entrega ñandú.pdf")).toBe("Acta_de_entrega_nandu.pdf");
    expect(safeEvidenceFileName("../../etc/passwd")).toBe("passwd");
    expect(safeEvidenceFileName("")).toBe("archivo");
  });
  it("arma la ruta con dealer y acuerdo como carpetas", () => {
    expect(evidenceStoragePath("d1", "a1", "f1", "acta.pdf")).toBe("d1/a1/f1-acta.pdf");
  });
});
