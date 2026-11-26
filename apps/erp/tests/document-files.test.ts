import { describe, expect, it } from "vitest";
import { validateDocumentFile } from "@/lib/document-files";

const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

describe("validateDocumentFile", () => {
  it("accepts allowed documents with matching signatures", () => {
    expect(validateDocumentFile({ name: "title.pdf", type: "application/pdf", size: 10, bytes: pdf })).toBeNull();
    expect(validateDocumentFile({ name: "photo.png", type: "image/png", size: 10, bytes: png })).toBeNull();
    expect(validateDocumentFile({ name: "photo.jpg", type: "image/jpeg", size: 10, bytes: jpeg })).toBeNull();
    expect(validateDocumentFile({ name: "photo.webp", type: "image/webp", size: 10, bytes: webp })).toBeNull();
    expect(validateDocumentFile({ name: "contract.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 10, bytes: zip })).toBeNull();
    expect(validateDocumentFile({ name: "sheet.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: 10, bytes: zip })).toBeNull();
  });

  it("rejects empty, oversized and unsupported files", () => {
    expect(validateDocumentFile({ name: "empty.pdf", type: "application/pdf", size: 0, bytes: pdf })).toMatch(/vacío/);
    expect(validateDocumentFile({ name: "big.pdf", type: "application/pdf", size: 11 * 1024 * 1024, bytes: pdf })).toMatch(/10 MB/);
    expect(validateDocumentFile({ name: "script.html", type: "text/html", size: 10, bytes: pdf })).toMatch(/no permitido/);
  });

  it("rejects files whose content does not match the declared type", () => {
    expect(validateDocumentFile({ name: "fake.pdf", type: "application/pdf", size: 10, bytes: png })).toMatch(/firma PDF/);
    expect(validateDocumentFile({ name: "fake.png", type: "image/png", size: 10, bytes: pdf })).toMatch(/imagen PNG/);
    expect(validateDocumentFile({ name: "fake.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 10, bytes: pdf })).toBe("El archivo no contiene una firma ZIP válida.");
    expect(validateDocumentFile({ name: "fake.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: 10, bytes: pdf })).toBe("El archivo no contiene una firma ZIP válida.");
  });
});
