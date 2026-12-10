import type { DocumentStage } from "@/lib/document-process-rules";

/**
 * Etapa documental que una venta debe cumplir para avanzar, según su estado: un borrador se confirma, una orden
 * confirmada se factura y una facturada se entrega. Después de la entrega solo quedan trámites.
 */
export const ACTIVE_STAGE_BY_STATUS: Record<string, DocumentStage | null> = {
  draft: "before_confirm",
  confirmed: "before_invoice",
  invoiced: "before_delivery",
  delivered: "post_delivery"
};

export function activeDocumentStage(orderStatus: string): DocumentStage | null {
  return ACTIVE_STAGE_BY_STATUS[orderStatus] ?? null;
}

/**
 * Etapas para las que el panel ofrece hoy autorizar una excepción de un documento: solo la etapa que la venta debe
 * cumplir ahora. Ofrecer "antes de emitir factura" mientras la venta se está por confirmar confundía y invitaba a
 * autorizar con meses de anticipación una excepción de la que todavía no se sabe nada.
 */
export function exceptionStagesFor(itemStages: readonly DocumentStage[], activeStage: DocumentStage | null): DocumentStage[] {
  // Los trámites posteriores a la entrega no bloquean nada, así que no admiten excepción.
  return activeStage && activeStage !== "post_delivery" && itemStages.includes(activeStage) ? [activeStage] : [];
}

/** Separa los documentos pendientes entre los que bloquean el paso actual y los de otras etapas. */
export function splitPendingStages(
  pendingStages: readonly DocumentStage[],
  activeStage: DocumentStage | null
): { current: DocumentStage[]; other: DocumentStage[] } {
  return {
    current: pendingStages.filter((stage) => stage === activeStage),
    other: pendingStages.filter((stage) => stage !== activeStage)
  };
}
