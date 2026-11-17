/**
 * Checklist documental de una venta (#19). Cálculo puro.
 *
 * Las modalidades salen de la orden con la misma regla que usa la base de datos
 * (`validate_sale_order_documents`), de modo que lo que el panel muestra como
 * requerido es lo que el bloqueo exige. Si el dealer tiene una política activa
 * para la modalidad, los requisitos y las etapas salen de la política; si no,
 * se muestra la lista literal de D2 como vista previa (sin bloqueo).
 */

import { SALE_DOCUMENT_LABELS, SALE_DOCUMENT_LITERAL_LISTS } from "./sale-document-requirements";

export type DocumentStage = "before_confirm" | "before_invoice" | "before_delivery";

export const DOCUMENT_STAGE_LABELS: Record<DocumentStage, string> = {
  before_confirm: "Confirmar",
  before_invoice: "Facturar",
  before_delivery: "Entregar"
};

const STAGE_ORDER: DocumentStage[] = ["before_confirm", "before_invoice", "before_delivery"];

export interface OrderModalityInput {
  saleType: string;
  /** Nombre de la financiera principal (columna de la orden); solo se usa sin tramos. */
  financingInstitutionName: string | null;
  dealerFinancedAmount: number;
  legs: Array<{ position: number; creditor_kind: string; entity_name: string }>;
}

export interface OrderModalities {
  base: "bank_cash" | "bank" | "alfa_global";
  additional: boolean;
  modalities: string[];
}

const isAlfa = (name: string | null | undefined) => (name ?? "").trim().toLowerCase() === "alfa global";

export function resolveOrderModalities(input: OrderModalityInput): OrderModalities {
  let base: OrderModalities["base"];
  let additional: boolean;
  const legs = [...input.legs].sort((a, b) => a.position - b.position);

  if (legs.length > 0) {
    const first = legs[0]!;
    base = first.creditor_kind === "external" && isAlfa(first.entity_name) ? "alfa_global" : "bank";
    additional = legs.some((leg) => leg.creditor_kind === "dealer" || leg.position > 1);
  } else {
    base = input.saleType === "cash" ? "bank_cash" : isAlfa(input.financingInstitutionName) ? "alfa_global" : "bank";
    additional = input.dealerFinancedAmount > 0;
  }
  return { base, additional, modalities: additional ? [base, "bank_additional"] : [base] };
}

export interface ChecklistPolicy {
  modality: string;
  version: number;
  requirements: Array<{ stage: string; document_code: string }>;
}

export interface ChecklistDocument {
  id: string;
  sale_document_code: string | null;
  created_at: string;
  /** Versión dentro de la orden y el tipo; ausente se cuenta como 1. */
  version?: number;
}

export interface ChecklistItem {
  code: string;
  label: string;
  received: boolean;
  /** Cantidad de versiones recibidas de este tipo. */
  documentCount: number;
  /** Versión más reciente recibida; null mientras está pendiente. */
  currentVersion: number | null;
  lastReceivedAt: string | null;
  /** Etapas que se bloquean sin este documento; vacío en la vista previa. */
  stages: DocumentStage[];
}

export interface ModalityChecklist {
  modality: string;
  label: string;
  /** policy: requisitos de la política activa; preview: lista de D2 sin bloqueo. */
  source: "policy" | "preview";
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
  documents: ChecklistDocument[]
): ChecklistItem[] {
  return codes.map(({ code, stages }) => {
    const matches = documents.filter((document) => document.sale_document_code === code);
    const lastReceivedAt = matches.reduce<string | null>(
      (latest, document) => (latest === null || document.created_at > latest ? document.created_at : latest),
      null
    );
    const currentVersion = matches.length === 0 ? null : Math.max(...matches.map((document) => document.version ?? 1));
    return {
      code,
      label: SALE_DOCUMENT_LABELS[code] ?? code,
      received: matches.length > 0,
      documentCount: matches.length,
      currentVersion,
      lastReceivedAt,
      stages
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
  hasTradeIn: boolean;
}): ModalityChecklist[] {
  const result: ModalityChecklist[] = [];

  for (const modality of input.modalities) {
    const policy = input.policies.find((candidate) => candidate.modality === modality);
    if (policy) {
      const stagesByCode = new Map<string, Set<DocumentStage>>();
      for (const requirement of policy.requirements) {
        if (!STAGE_ORDER.includes(requirement.stage as DocumentStage)) continue;
        const stages = stagesByCode.get(requirement.document_code) ?? new Set<DocumentStage>();
        stages.add(requirement.stage as DocumentStage);
        stagesByCode.set(requirement.document_code, stages);
      }
      const codes = [...stagesByCode.entries()].map(([code, stages]) => ({
        code,
        stages: STAGE_ORDER.filter((stage) => stages.has(stage))
      }));
      result.push(summarize(modality, "policy", policy.version, toItems(codes, input.documents)));
    } else {
      const literal = (SALE_DOCUMENT_LITERAL_LISTS as Record<string, { codes: string[] } | undefined>)[modality];
      const codes = (literal?.codes ?? []).map((code) => ({ code, stages: [] as DocumentStage[] }));
      result.push(summarize(modality, "preview", null, toItems(codes, input.documents)));
    }
  }

  // La permuta se pide en D2 pero la base de datos todavía no la bloquea.
  if (input.hasTradeIn && !input.modalities.includes("alfa_global")) {
    const codes = SALE_DOCUMENT_LITERAL_LISTS.bank_trade_in.codes.map((code) => ({ code, stages: [] as DocumentStage[] }));
    result.push(summarize("bank_trade_in", "preview", null, toItems(codes, input.documents)));
  }

  return result;
}

/** Documentos que bloquean una etapa y siguen pendientes (solo con política activa). */
export function pendingByStage(checklists: ModalityChecklist[]): Record<DocumentStage, string[]> {
  const result: Record<DocumentStage, string[]> = { before_confirm: [], before_invoice: [], before_delivery: [] };
  for (const checklist of checklists) {
    if (checklist.source !== "policy") continue;
    for (const item of checklist.items) {
      if (item.received) continue;
      for (const stage of item.stages) {
        if (!result[stage].includes(item.label)) result[stage].push(item.label);
      }
    }
  }
  return result;
}
