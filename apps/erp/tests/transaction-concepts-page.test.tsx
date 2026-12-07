import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/data-table", () => ({
  DataTable: ({
    data,
    columns,
    toolbar
  }: {
    data: object[];
    columns: { key: string; cell: (row: never) => unknown }[];
    toolbar?: ReactNode;
  }) =>
    createElement(
      "div",
      null,
      toolbar,
      createElement(
        "table",
        null,
        data.map((row, index) =>
          createElement(
            "tr",
            { key: index },
            columns.map((column) => createElement("td", { key: column.key }, column.cell(row as never) as never))
          )
        )
      )
    )
}));

vi.mock("@/components/form-dialog", () => ({
  FormDialog: ({ trigger }: { trigger: ReactNode }) => trigger ?? null
}));

import { TransactionConceptsClient } from "../src/app/(dashboard)/accounting/concepts/concepts-client";

describe("TransactionConceptsClient", () => {
  it("shows the catalog to finance viewers without write actions unless designated approver", () => {
    const html = renderToStaticMarkup(createElement(TransactionConceptsClient, {
      role: "viewer",
      currentProfileId: "viewer-1",
      concepts: [{
        id: "concept-1",
        name: "Venta de vehículo",
        scope: "banco",
        direction: "entrada",
        account_id: "account-1",
        is_active: true
      }],
      accounts: [{ id: "account-1", code: "1101", name: "Banco Popular" }],
      proposals: [{
        id: "proposal-1",
        concept_id: "concept-1",
        proposed_account_id: "account-1",
        proposed_by: "finance-1",
        proposed_at: "2026-12-07T00:00:00Z"
      }],
      approvers: [],
      profiles: [{ id: "finance-1", full_name: "Ana Finanzas", role: "finance", is_active: true }],
      isApprover: false
    }));

    expect(html).toContain("Venta de vehículo");
    expect(html).toContain("Banco Popular");
    expect(html).toContain("Entrada");
    expect(html).toContain("Propuestas pendientes (1)");
    expect(html).not.toContain("Nuevo concepto");
    expect(html).not.toContain("Cargar conceptos sugeridos");
    expect(html).not.toContain("Revisar");
    expect(html).not.toContain("Contador designado");
  });

  it("shows Revisar to designated viewer approver and Contador designado to owner", () => {
    const html = renderToStaticMarkup(createElement(TransactionConceptsClient, {
      role: "owner",
      currentProfileId: "owner-1",
      concepts: [{
        id: "concept-1",
        name: "Comisión bancaria",
        scope: "banco",
        direction: "salida",
        account_id: null,
        is_active: true
      }],
      accounts: [{ id: "account-2", code: "6101", name: "Comisiones" }],
      proposals: [{
        id: "proposal-1",
        concept_id: "concept-1",
        proposed_account_id: "account-2",
        proposed_by: "finance-1",
        proposed_at: "2026-12-07T00:00:00Z"
      }],
      approvers: [{ profile_id: "owner-1", is_active: true, designated_at: "2026-12-07T00:00:00Z" }],
      profiles: [
        { id: "owner-1", full_name: "Owner", role: "owner", is_active: true },
        { id: "finance-1", full_name: "Ana Finanzas", role: "finance", is_active: true }
      ],
      isApprover: true
    }));

    expect(html).toContain("Revisar");
    expect(html).toContain("Cargar conceptos sugeridos");
    expect(html).toContain("Contador designado");
    expect(html).toContain("Revocar");
  });
});
