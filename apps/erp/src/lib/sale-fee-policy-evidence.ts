export const MAX_SALE_FEE_POLICY_EVIDENCE_BYTES = 10 * 1024 * 1024;

export type SaleFeePolicyEvidenceFile = {
  extension: "pdf" | "xml" | "jpg" | "jpeg" | "png";
  mime: "application/pdf" | "application/xml" | "text/xml" | "image/jpeg" | "image/png";
};

const matchesXmlHeader = (bytes: Uint8Array): boolean => {
  let prefix: string;
  try {
    prefix = new TextDecoder("utf-8", { fatal: true })
      .decode(bytes.subarray(0, 4096))
      .replace(/^\uFEFF/, "")
      .trimStart();
  } catch {
    return false;
  }
  // shortcut: validates the XML declaration/root opening only; use a parser if full-document validation is required.
  return /^<\?xml[\s\S]*?\?>\s*<[A-Za-z_:][\w:.-]*(?:\s|\/?>)/.test(prefix)
    || /^<[A-Za-z_:][\w:.-]*(?:\s|\/?>)/.test(prefix);
};

export async function validateSaleFeePolicyEvidenceFile(file: File): Promise<SaleFeePolicyEvidenceFile | null> {
  if (!file.size || file.size > MAX_SALE_FEE_POLICY_EVIDENCE_BYTES) return null;

  const extension = file.name.split(".").pop()?.toLowerCase();
  const mime = file.type.toLowerCase();
  const allowedMime = extension === "pdf" ? mime === "application/pdf"
    : extension === "xml" ? mime === "application/xml" || mime === "text/xml"
      : extension === "jpg" || extension === "jpeg" ? mime === "image/jpeg"
        : extension === "png" ? mime === "image/png"
          : false;
  if (!allowedMime || !extension) return null;

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return null;
  }

  const valid = extension === "pdf"
    ? bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
    : extension === "xml"
      ? matchesXmlHeader(bytes)
      : extension === "jpg" || extension === "jpeg"
        ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes.length >= 8
          && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
          && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;

  return valid ? { extension: extension as SaleFeePolicyEvidenceFile["extension"], mime: mime as SaleFeePolicyEvidenceFile["mime"] } : null;
}

export async function isProfessionalApprovalPdf(file: File): Promise<boolean> {
  return (await validateSaleFeePolicyEvidenceFile(file))?.mime === "application/pdf";
}
