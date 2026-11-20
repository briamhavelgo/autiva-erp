import { SALE_DOCUMENT_LABELS } from "./sale-document-requirements";
import { fmtDate } from "./format";
import type { DocumentModelInfo } from "./pdf-documents";

/** Datos del modelo aprobado que se imprimen en el pie de cada página del documento emitido. */
export function documentModelInfo(
  documentCode: string,
  version: { version_no: number; effective_from: string | null }
): DocumentModelInfo {
  return {
    label: SALE_DOCUMENT_LABELS[documentCode] ?? documentCode,
    versionNo: version.version_no,
    effectiveFrom: version.effective_from ? fmtDate(version.effective_from) : "sin fecha"
  };
}
