import { safeClaimFileName } from "@/lib/claim-attachments";

// Adjuntos por cliente (documentos de identidad y autorizaciones). Mismas reglas de archivo que las
// reclamaciones: PDF, JPEG, PNG o WEBP de hasta 10 MB, validados también por su firma real.
export { MAX_CLAIM_ATTACHMENT_BYTES as MAX_CUSTOMER_ATTACHMENT_BYTES } from "@/lib/claim-attachments";

export const CUSTOMER_ATTACHMENT_BUCKET = "customer-documents";

export const CUSTOMER_ATTACHMENT_KINDS = [
  "identity",
  "address_proof",
  "company_registry",
  "power_of_attorney",
  "funds_origin",
  "cash_report_receipt",
  "authorization",
  "other"
] as const;
export type CustomerAttachmentKind = (typeof CUSTOMER_ATTACHMENT_KINDS)[number];

export const CUSTOMER_ATTACHMENT_KIND_LABELS: Record<CustomerAttachmentKind, string> = {
  identity: "Documento de identidad",
  address_proof: "Comprobante de domicilio (recibo de servicio)",
  company_registry: "Registro Mercantil o documento de constitución",
  power_of_attorney: "Poder de representación",
  funds_origin: "Soporte del origen de los fondos",
  cash_report_receipt: "Acuse del reporte de efectivo (RTE)",
  authorization: "Autorización",
  other: "Otro documento"
};

// Los documentos de identidad son datos personales: los mismos roles que editan clientes los leen y los
// adjuntan; retirar un documento queda para quien administra. Replica las políticas de la tabla y del bucket.
export const CUSTOMER_ATTACHMENT_READ_ROLES = ["owner", "admin", "manager", "sales", "finance"] as const;
export const CUSTOMER_ATTACHMENT_REMOVE_ROLES = ["owner", "admin", "manager"] as const;

export function canViewCustomerAttachments(role: string | null | undefined): boolean {
  return CUSTOMER_ATTACHMENT_READ_ROLES.some((allowed) => allowed === role);
}

export function canRemoveCustomerAttachments(role: string | null | undefined): boolean {
  return CUSTOMER_ATTACHMENT_REMOVE_ROLES.some((allowed) => allowed === role);
}

export function isCustomerAttachmentKind(value: unknown): value is CustomerAttachmentKind {
  return typeof value === "string" && (CUSTOMER_ATTACHMENT_KINDS as readonly string[]).includes(value);
}

/** Carpeta <dealer_id>/<customer_id>/ y nombre <uuid>-<archivo>: la política de storage aísla por la primera carpeta. */
export function customerAttachmentPath(dealerId: string, customerId: string, fileId: string, fileName: string): string {
  return `${dealerId}/${customerId}/${fileId}-${safeClaimFileName(fileName)}`;
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
