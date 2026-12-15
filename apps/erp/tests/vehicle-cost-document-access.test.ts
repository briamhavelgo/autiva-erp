import { describe, expect, it, vi } from "vitest";
import { costComponentDocumentProps, loadVehicleCostDocumentNcfs } from "@/app/(dashboard)/inventory/[id]/vehicle-cost-document-access";

const documentId = "d9222222-2222-4222-8222-000000000103";
const dealerId = "d9222222-2222-4222-8222-000000000001";

function documentQuery(data: { id: string; ncf: string | null }[] | null) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(async () => ({ data, error: data ? null : { message: "RLS hidden" } }))
  };
  return { from: vi.fn(() => query), query };
}

describe("vehicle cost document references", () => {
  it("does not query or serialize invoice details for inventory-only users", async () => {
    const client = documentQuery([{ id: documentId, ncf: "B0100000197" }]);
    const ncfs = await loadVehicleCostDocumentNcfs(client as never, dealerId, false, [documentId]);

    expect(client.from).not.toHaveBeenCalled();
    expect(costComponentDocumentProps(false, documentId, ncfs)).toEqual({
      supplier_tax_document_id: null,
      supplier_tax_document_ncf: null
    });
  });

  it("uses the session query for finance and falls back to the linked UUID when RLS hides NCF", async () => {
    const client = documentQuery(null);
    const ncfs = await loadVehicleCostDocumentNcfs(client as never, dealerId, true, [documentId]);

    expect(client.from).toHaveBeenCalledWith("supplier_tax_documents");
    expect(client.query.eq).toHaveBeenCalledWith("dealer_id", dealerId);
    expect(client.query.in).toHaveBeenCalledWith("id", [documentId]);
    expect(costComponentDocumentProps(true, documentId, ncfs)).toEqual({
      supplier_tax_document_id: documentId,
      supplier_tax_document_ncf: null
    });
  });
});
