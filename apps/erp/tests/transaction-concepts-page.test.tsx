import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/data-table", () => ({
  DataTable: ({ data, columns }: { data: object[]; columns: { key: string; cell: (row: never) => unknown }[] }) =>
    createElement("table", null, data.map((row, index) =>
      createElement("tr", { key: index }, columns.map((column) =>
        createElement("td", { key: column.key }, column.cell(row as never) as never)
      ))
    ))
}));

vi.mock("@/components/form-dialog", () => ({
  FormDialog: () => null
}));

import { TransactionConceptsClient } from "../src/app/(dashboard)/accounting/concepts/concepts-client";

describe("TransactionConceptsClient", () => {
  it("shows the catalog to finance viewers without write actions", () => {
    const html = renderToStaticMarkup(createElement(TransactionConceptsClient, {
      role: "viewer",
      concepts: [{
        id: "concept-1",
        name: "Venta de vehículo",
        scope: "banco",
        direction: "entrada",
        account_id: "account-1",
        is_active: true
      }],
      accounts: [{ id: "account-1", code: "1101", name: "Banco Popular" }]
    }));

    expect(html).toContain("Venta de vehículo");
    expect(html).toContain("Banco Popular");
    expect(html).toContain("Entrada");
    expect(html).not.toContain("Nuevo concepto");
    expect(html).not.toContain("Desactivar");
  });
});
