import "server-only";
import { createSupabaseServerClient } from "@autiva/database";

export async function loadVehicleCostDocumentNcfs(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  canUnlinkCosts: boolean,
  documentIds: string[]
) {
  if (!canUnlinkCosts || documentIds.length === 0) return new Map<string, string | null>();

  const { data } = await supabase
    .from("supplier_tax_documents")
    .select("id, ncf")
    .eq("dealer_id", dealerId)
    .in("id", documentIds);
  return new Map((data ?? []).map((document) => [document.id, document.ncf]));
}

export function costComponentDocumentProps(
  canUnlinkCosts: boolean,
  documentId: string | null,
  ncfs: ReadonlyMap<string, string | null>
) {
  return {
    supplier_tax_document_id: canUnlinkCosts ? documentId : null,
    supplier_tax_document_ncf: canUnlinkCosts && documentId ? ncfs.get(documentId) ?? null : null
  };
}
