import {
  MAX_CLAIM_ATTACHMENT_BYTES,
  safeClaimFileName,
  validateClaimAttachment,
} from "@/lib/claim-attachments";

export const FINANCE_ATTACHMENTS_BUCKET = "finance-attachments";
export const MAX_FINANCE_ATTACHMENT_BYTES = MAX_CLAIM_ATTACHMENT_BYTES;

export const ALLOWED_FINANCE_ATTACHMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function buildTransactionAttachmentPath(
  dealerId: string,
  transactionId: string,
  fileId: string,
  fileName: string
): string {
  return `${dealerId}/${transactionId}/${fileId}-${safeClaimFileName(fileName)}`;
}

export function isValidTransactionAttachmentPath(
  path: string,
  dealerId: string,
  transactionId: string
): boolean {
  const prefix = `${dealerId}/${transactionId}/`;
  return path.startsWith(prefix) && path.length > prefix.length && !path.includes("..");
}

export { validateClaimAttachment as validateTransactionAttachment };
