import { describe, expect, it } from "vitest";
import {
  EXIT_EVIDENCE_BUCKET, MAX_EVIDENCES_PER_PHASE, MAX_EVIDENCE_BATCH_BYTES, exitEvidencePath, isExitEvidencePhase,
  validateExitEvidenceBatch, type ExitEvidenceFile
} from "@/lib/vehicle-exit-evidences";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0, 0, 0]);

function photo(name = "frente.jpg", overrides: Partial<ExitEvidenceFile> = {}): ExitEvidenceFile {
  return { name, type: "image/jpeg", size: 1024, bytes: JPEG, ...overrides };
}

describe("isExitEvidencePhase", () => {
  it("acepta solo salida y regreso", () => {
    expect(isExitEvidencePhase("out")).toBe(true);
    expect(isExitEvidencePhase("return")).toBe(true);
    expect(isExitEvidencePhase("other")).toBe(false);
    expect(isExitEvidencePhase("")).toBe(false);
  });
});

describe("validateExitEvidenceBatch", () => {
  it("acepta varias imágenes válidas", () => {
    expect(validateExitEvidenceBatch([photo(), photo("lateral.png", { type: "image/png", bytes: PNG })], 0)).toBeNull();
  });

  it("exige al menos una foto", () => {
    expect(validateExitEvidenceBatch([], 0)).toBe("Elige al menos una foto.");
  });

  it("no pasa del máximo por etapa y dice cuántas caben", () => {
    expect(validateExitEvidenceBatch([photo()], MAX_EVIDENCES_PER_PHASE)).toMatch(/máximo/);
    expect(validateExitEvidenceBatch([photo(), photo("b.jpg")], MAX_EVIDENCES_PER_PHASE - 1)).toBe("Solo caben 1 foto más en esta etapa (máximo 10).");
    expect(validateExitEvidenceBatch([photo()], MAX_EVIDENCES_PER_PHASE - 1)).toBeNull();
  });

  it("limita el tamaño total del envío", () => {
    const heavy = [photo("a.jpg", { size: MAX_EVIDENCE_BATCH_BYTES }), photo("b.jpg", { size: 1 })];
    expect(validateExitEvidenceBatch(heavy, 0)).toMatch(/10 MB en total/);
  });

  it("rechaza PDF: aquí solo hay fotos", () => {
    expect(validateExitEvidenceBatch([photo("conduce.pdf", { type: "application/pdf", bytes: PDF })], 0)).toMatch(/solo se aceptan fotos/);
  });

  it("rechaza un archivo cuyo contenido no es la imagen que dice ser", () => {
    expect(validateExitEvidenceBatch([photo("falsa.jpg", { bytes: PNG })], 0)).toMatch(/JPEG válida/);
  });

  it("rechaza tipos que no son imagen y archivos vacíos", () => {
    expect(validateExitEvidenceBatch([photo("nota.txt", { type: "text/plain" })], 0)).toMatch(/Solo se aceptan/);
    expect(validateExitEvidenceBatch([photo("vacia.jpg", { size: 0 })], 0)).toMatch(/vacío/);
  });
});

describe("exitEvidencePath", () => {
  it("guarda bajo <dealer>/<conduce>/ con un nombre seguro", () => {
    const path = exitEvidencePath("dealer-1", "exit-1", "file-1", "Foto frontal ñ.JPG");
    expect(path.startsWith("dealer-1/exit-1/file-1-")).toBe(true);
    expect(path).not.toMatch(/[ ñ]/);
    expect(EXIT_EVIDENCE_BUCKET).toBe("vehicle-exit-evidences");
  });
});
