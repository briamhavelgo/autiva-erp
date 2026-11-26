import { describe, expect, it } from "vitest";
import {
  isProfessionalApprovalPdf,
  validateSaleFeePolicyEvidenceFile
} from "@/lib/sale-fee-policy-evidence";

const file = (bytes: Uint8Array, name: string, type: string) => new File([
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
], name, { type });

describe("sale fee policy evidence files", () => {
  it.each([
    [new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), "agreement.pdf", "application/pdf", "application/pdf", "pdf"],
    [new TextEncoder().encode('<?xml version="1.0"?><invoice/>'), "invoice.xml", "text/xml", "text/xml", "xml"],
    [new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "photo.jpeg", "image/jpeg", "image/jpeg", "jpeg"],
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "scan.png", "image/png", "image/png", "png"]
  ] as const)("accepts a valid %s file", async (bytes, name, type, mime, extension) => {
    await expect(validateSaleFeePolicyEvidenceFile(file(bytes, name, type))).resolves.toEqual({ mime, extension });
  });

  it("rejects unsupported extensions and MIME/extension mismatches", async () => {
    await expect(validateSaleFeePolicyEvidenceFile(file(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "malware.exe", "application/pdf"
    ))).resolves.toBeNull();
    await expect(validateSaleFeePolicyEvidenceFile(file(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "agreement.pdf", "image/png"
    ))).resolves.toBeNull();
  });

  it("rejects content that does not match the declared format", async () => {
    await expect(validateSaleFeePolicyEvidenceFile(file(
      new TextEncoder().encode("<html>not a PDF</html>"), "agreement.pdf", "application/pdf"
    ))).resolves.toBeNull();
    await expect(validateSaleFeePolicyEvidenceFile(file(
      new TextEncoder().encode("not XML"), "invoice.xml", "application/xml"
    ))).resolves.toBeNull();
  });

  it("rejects empty files and files larger than 10 MB", async () => {
    await expect(validateSaleFeePolicyEvidenceFile(file(new Uint8Array(), "empty.pdf", "application/pdf"))).resolves.toBeNull();
    await expect(validateSaleFeePolicyEvidenceFile(file(
      new Uint8Array(10 * 1024 * 1024 + 1), "large.pdf", "application/pdf"
    ))).resolves.toBeNull();
  });

  it("allows declared professional evidence only as a valid PDF", async () => {
    await expect(isProfessionalApprovalPdf(file(
      new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "approval.pdf", "application/pdf"
    ))).resolves.toBe(true);
    await expect(isProfessionalApprovalPdf(file(
      new Uint8Array([0xff, 0xd8, 0xff]), "approval.jpg", "image/jpeg"
    ))).resolves.toBe(false);
  });
});
