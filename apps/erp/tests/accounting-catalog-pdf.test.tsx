import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { AccountingCatalogPdf } from "@/lib/accounting-catalog-pdf";

describe("catálogo imprimible: pdf", () => {
  it("genera un PDF válido con y sin cuentas", async () => {
    const withRows = await renderToBuffer(
      <AccountingCatalogPdf
        statusLabel="Todas"
        rows={[{
          id: "a", parent_id: null, code: "01.01", name: "Caja", group_key: "asset",
          level: 1, is_postable: true, is_active: true, depth: 0
        }]}
      />
    );
    expect(withRows.subarray(0, 5).toString()).toBe("%PDF-");
    const empty = await renderToBuffer(<AccountingCatalogPdf statusLabel="Activas" rows={[]} />);
    expect(empty.length).toBeGreaterThan(0);
  });
});
