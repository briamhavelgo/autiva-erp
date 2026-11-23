import type { SupabaseClient } from "@supabase/supabase-js";
import { SALE_DOCUMENT_LABELS } from "./sale-document-requirements";

export interface DossierDocument {
  id: string;
  name: string;
  mime: string | null;
  size: number | null;
  created_at: string;
  sale_document_code: string | null;
  version: number;
  is_current: boolean;
}

export interface DossierGroup {
  /** Código del tipo; null agrupa los documentos sin tipo. */
  code: string | null;
  label: string;
  /** Versión vigente (la más reciente). */
  current: DossierDocument;
  /** Versiones anteriores, de la más reciente a la más antigua. */
  history: DossierDocument[];
}

function byVersionDesc(a: DossierDocument, b: DossierDocument): number {
  return b.version - a.version || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);
}

export interface DossierOrderDocument {
  id: string;
  name: string;
  sale_order_id: string;
  sale_document_code: string | null;
  version: number;
  created_at: string;
}

/**
 * Un solo `.in()` con todas las ventas de un cliente grande se pasa del límite de URL de PostgREST
 * y rompe la ficha; se consulta en lotes, como el diario (#25).
 */
export const DOSSIER_ORDER_BATCH = 200;

/** Documentos vigentes de varias ventas, en lotes para mantener corta la URL de PostgREST. */
export async function currentDocumentsForOrders(
  supabase: SupabaseClient,
  dealerId: string,
  orderIds: string[]
): Promise<DossierOrderDocument[]> {
  const documents: DossierOrderDocument[] = [];
  for (let start = 0; start < orderIds.length; start += DOSSIER_ORDER_BATCH) {
    const { data, error } = await supabase
      .from("documents")
      .select("id, name, created_at, sale_order_id, sale_document_code, version")
      .eq("dealer_id", dealerId)
      .eq("is_current", true)
      .in("sale_order_id", orderIds.slice(start, start + DOSSIER_ORDER_BATCH))
      .order("created_at", { ascending: false });
    if (error) throw new Error(`No se pudo leer el expediente: ${error.message}`);
    documents.push(...(data ?? []));
  }
  return documents;
}

/**
 * Agrupa los documentos de una venta por tipo. La vigente es la marcada `is_current`; si por
 * datos viejos ninguna lo está, se toma la de mayor versión. Los documentos sin tipo no se
 * versionan: cada uno es su propio grupo.
 */
export function groupDossier(documents: DossierDocument[]): DossierGroup[] {
  const typed = new Map<string, DossierDocument[]>();
  const untyped: DossierDocument[] = [];
  for (const document of documents) {
    if (!document.sale_document_code) {
      untyped.push(document);
      continue;
    }
    const list = typed.get(document.sale_document_code) ?? [];
    list.push(document);
    typed.set(document.sale_document_code, list);
  }

  const groups: DossierGroup[] = [];
  for (const [code, list] of typed) {
    const sorted = [...list].sort(byVersionDesc);
    const current = sorted.find((document) => document.is_current) ?? sorted[0]!;
    groups.push({
      code,
      label: SALE_DOCUMENT_LABELS[code] ?? code,
      current,
      history: sorted.filter((document) => document.id !== current.id)
    });
  }
  for (const document of untyped) {
    groups.push({ code: null, label: "Sin tipo", current: document, history: [] });
  }

  // Lo más reciente arriba.
  return groups.sort((a, b) => (a.current.created_at < b.current.created_at ? 1 : a.current.created_at > b.current.created_at ? -1 : 0));
}
