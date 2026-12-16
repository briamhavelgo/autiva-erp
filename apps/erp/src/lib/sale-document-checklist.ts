/**
 * Checklist documental de una venta (#19). Cálculo puro.
 *
 * Las modalidades salen de la orden con la misma regla que usa la base de datos
 * (`validate_sale_order_documents`), de modo que lo que el panel muestra como
 * requerido es lo que el bloqueo exige. Si el dealer tiene una política activa
 * para la modalidad, los requisitos y las etapas salen de la política; si no,
 * se muestra la lista literal de D2 como vista previa (sin bloqueo).
 */

import { SALE_DOCUMENT_LABELS, SALE_DOCUMENT_LITERAL_LISTS, SALE_DOCUMENT_TRADE_IN_GATE_CODES } from "./sale-document-requirements";

export type DocumentStage = "before_confirm" | "before_invoice" | "before_delivery";

export const DOCUMENT_STAGE_LABELS: Record<DocumentStage, string> = {
  before_confirm: "Confirmar",
  before_invoice: "Facturar",
  before_delivery: "Entregar"
};

const STAGE_ORDER: DocumentStage[] = ["before_confirm", "before_invoice", "before_delivery"];
const REVIEW_STATUS_LABELS = {
  not_received: "No recibido",
  pending_review: "Recibido, pendiente de revisión",
  accepted: "Aprobado",
  rejected: "Rechazado"
} as const;

const SUPPORTED_MODALITIES = ["financing", "bank", "bank_cash", "bank_additional"] as const;

export function parseResolvedOrderModalities(value: unknown): string[] | null {
  if (!value || typeof value !== "object") return null;
  const result = value as { base?: unknown; additional?: unknown; modalities?: unknown };
  if (
    !SUPPORTED_MODALITIES.includes(result.base as (typeof SUPPORTED_MODALITIES)[number])
    || typeof result.additional !== "boolean"
    || !Array.isArray(result.modalities)
    || result.modalities.length !== (result.additional ? 2 : 1)
    || result.modalities[0] !== result.base
    || (result.additional && result.modalities[1] !== "bank_additional")
    || result.modalities.some((modality) => typeof modality !== "string" || !SUPPORTED_MODALITIES.includes(modality as (typeof SUPPORTED_MODALITIES)[number]))
  ) return null;
  return result.modalities as string[];
}

export interface ChecklistPolicy {
  id?: string;
  modality: string;
  version: number;
  requirements: Array<{ stage: string; document_code: string }>;
}

export interface ChecklistException {
  id: string;
  policy_id: string;
  modality: string;
  stage: string;
  document_code: string;
  reason: string;
  actor_profile_id: string;
  created_at: string;
}

export interface AppliedChecklistException {
  id: string;
  stage: DocumentStage;
  reason: string;
  actorProfileId: string;
  createdAt: string;
}

export interface ChecklistDocument {
  id: string;
  sale_document_code: string | null;
  created_at: string;
  /** Versión dentro de la orden y el tipo; ausente se cuenta como 1. */
  version?: number;
  is_current?: boolean;
  review_status?: string | null;
}

export type ChecklistReviewStatus = "not_received" | "pending_review" | "accepted" | "rejected";

export interface ChecklistItem {
  code: string;
  label: string;
  received: boolean;
  reviewStatus: ChecklistReviewStatus;
  statusLabel: string;
  /** Cantidad de versiones recibidas de este tipo. */
  documentCount: number;
  /** Versión más reciente recibida; null mientras está pendiente. */
  currentVersion: number | null;
  lastReceivedAt: string | null;
  /** Etapas que se bloquean sin este documento; vacío en la vista previa. */
  stages: DocumentStage[];
  exceptions: AppliedChecklistException[];
}

export interface ModalityChecklist {
  modality: string;
  label: string;
  /** policy: requisitos de la política activa; catalog: gates activos; preview: lista D2 sin bloqueo. */
  source: "policy" | "catalog" | "preview";
  policyVersion: number | null;
  items: ChecklistItem[];
  received: number;
  pending: number;
}

function modalityLabel(modality: string): string {
  const literal = (SALE_DOCUMENT_LITERAL_LISTS as Record<string, { label: string } | undefined>)[modality];
  return literal?.label ?? modality;
}

function toItems(
  codes: Array<{ code: string; stages: DocumentStage[] }>,
  documents: ChecklistDocument[],
  exceptions: Array<AppliedChecklistException & { code: string }> = []
): ChecklistItem[] {
  return codes.map(({ code, stages }) => {
    const matches = documents
      .filter((document) => document.sale_document_code === code && document.review_status !== "superseded")
      .sort((a, b) => (b.version ?? 1) - (a.version ?? 1) || b.created_at.localeCompare(a.created_at));
    const currentDocuments = matches.some((document) => document.is_current)
      ? matches.filter((document) => document.is_current)
      : matches;
    const latest = currentDocuments[0];
    const reviewStatus: ChecklistReviewStatus = !latest
      ? "not_received"
      : latest.review_status === "accepted" || latest.review_status === "rejected"
        ? latest.review_status
        : "pending_review";
    const lastReceivedAt = matches.reduce<string | null>(
      (latest, document) => (latest === null || document.created_at > latest ? document.created_at : latest),
      null
    );
    const currentVersion = matches.length === 0 ? null : Math.max(...matches.map((document) => document.version ?? 1));
    return {
      code,
      label: SALE_DOCUMENT_LABELS[code] ?? code,
      received: matches.length > 0,
      reviewStatus,
      statusLabel: REVIEW_STATUS_LABELS[reviewStatus],
      documentCount: matches.length,
      currentVersion,
      lastReceivedAt,
      stages,
      // Cada excepción pertenece solo a su documento; compartirla con los demás ítems ocultaba
      // los formularios de excepción de requisitos aún pendientes (H-02 QA 2026-12-16).
      exceptions: exceptions
        .filter((exception) => exception.code === code && exception.stage in DOCUMENT_STAGE_LABELS)
        .map(({ code: _code, ...exception }) => exception)
    };
  });
}

function summarize(modality: string, source: ModalityChecklist["source"], version: number | null, items: ChecklistItem[]): ModalityChecklist {
  const received = items.filter((item) => item.received).length;
  return { modality, label: modalityLabel(modality), source, policyVersion: version, items, received, pending: items.length - received };
}

export function buildOrderChecklists(input: {
  modalities: string[];
  policies: ChecklistPolicy[];
  documents: ChecklistDocument[];
  exceptions?: ChecklistException[];
  hasTradeIn: boolean;
  hasDiscount?: boolean;
  activeTradeInRequirements?: Array<{ code: string; stage: DocumentStage }>;
}): ModalityChecklist[] {
  const result: ModalityChecklist[] = [];

  for (const modality of input.modalities) {
    const showDiscountRecognition = input.hasDiscount === true
      && input.modalities[0] !== "financing"
      && ["bank", "bank_cash", "bank_additional"].includes(modality);
    const policy = input.policies.find((candidate) => candidate.modality === modality);
    if (policy) {
      const stagesByCode = new Map<string, Set<DocumentStage>>();
      for (const requirement of policy.requirements) {
        if (requirement.document_code === "reconocimiento_descuento" && !showDiscountRecognition) continue;
        if (SALE_DOCUMENT_TRADE_IN_GATE_CODES.includes(requirement.document_code as (typeof SALE_DOCUMENT_TRADE_IN_GATE_CODES)[number])) continue;
        if (!STAGE_ORDER.includes(requirement.stage as DocumentStage)) continue;
        const stages = stagesByCode.get(requirement.document_code) ?? new Set<DocumentStage>();
        stages.add(requirement.stage as DocumentStage);
        stagesByCode.set(requirement.document_code, stages);
      }
      if (showDiscountRecognition && !stagesByCode.has("reconocimiento_descuento")) {
        stagesByCode.set("reconocimiento_descuento", new Set());
      }
      if (modality === "bank" && input.hasTradeIn) {
        for (const code of SALE_DOCUMENT_TRADE_IN_GATE_CODES) {
          const activeRequirement = input.activeTradeInRequirements?.find((requirement) => requirement.code === code);
          stagesByCode.set(code, activeRequirement ? new Set([activeRequirement.stage]) : new Set());
        }
      }
      const codes = [...stagesByCode.entries()].map(([code, stages]) => ({
        code,
        stages: STAGE_ORDER.filter((stage) => stages.has(stage))
      }));
      const exceptions = (input.exceptions ?? [])
        .filter((exception) => exception.policy_id === policy.id && exception.modality === modality)
        .flatMap((exception) => {
          const isCurrentRequirement = policy.requirements.some((requirement) =>
            requirement.stage === exception.stage && requirement.document_code === exception.document_code
          );
          if (!isCurrentRequirement || !STAGE_ORDER.includes(exception.stage as DocumentStage)) return [];
          return [{
            id: exception.id,
            stage: exception.stage as DocumentStage,
            code: exception.document_code,
            reason: exception.reason,
            actorProfileId: exception.actor_profile_id,
            createdAt: exception.created_at
          }];
        });
      result.push(summarize(modality, "policy", policy.version, toItems(
        codes,
        input.documents,
        exceptions
          .filter((exception) => codes.some((item) => item.code === exception.code && item.stages.includes(exception.stage)))
          .map(({ id, stage, code, reason, actorProfileId, createdAt }) => ({ id, stage, code, reason, actorProfileId, createdAt }))
      )));
    } else {
      const literal = (SALE_DOCUMENT_LITERAL_LISTS as Record<string, { codes: string[] } | undefined>)[modality];
      const activeRequirements = modality === "bank" && input.hasTradeIn
        ? input.activeTradeInRequirements ?? []
        : [];
      const activeByCode = new Map(activeRequirements.map(({ code, stage }) => [code, stage]));
      const codes = [...new Set([
        ...(literal?.codes ?? []),
        ...(showDiscountRecognition ? ["reconocimiento_descuento"] : []),
        ...(modality === "bank" && input.hasTradeIn ? SALE_DOCUMENT_TRADE_IN_GATE_CODES : [])
      ])].map((code) => ({
        code,
        stages: activeByCode.has(code) ? [activeByCode.get(code)!] : []
      }));
      result.push(summarize(modality, activeRequirements.length > 0 ? "catalog" : "preview", null, toItems(codes, input.documents)));
    }
  }

  return result;
}

/** Documentos aplicables que bloquean una etapa y siguen pendientes. */
export function pendingByStage(checklists: ModalityChecklist[]): Record<DocumentStage, string[]> {
  const result: Record<DocumentStage, string[]> = { before_confirm: [], before_invoice: [], before_delivery: [] };
  for (const checklist of checklists) {
    if (checklist.source === "preview") continue;
    for (const item of checklist.items) {
      if (item.reviewStatus === "accepted") continue;
      for (const stage of item.stages) {
        if (item.exceptions.some((exception) => exception.stage === stage)) continue;
        if (!result[stage].includes(item.label)) result[stage].push(item.label);
      }
    }
  }
  return result;
}
