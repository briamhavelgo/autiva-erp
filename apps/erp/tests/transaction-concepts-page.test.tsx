import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import { PermissionsProvider } from "@/components/permissions-context";
import { resolvePermissions } from "@/lib/effective-permissions";

const withRole = (role: string, node: ReactNode) => createElement(PermissionsProvider, { permissions: [...resolvePermissions(role)], children: node });

const { requireActiveDealerMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@/components/page-header", () => ({ PageHeader: ({ title }: { title: string }) => createElement("h1", null, title) }));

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
  FormDialog: ({ trigger, children }: { trigger: ReactNode; children?: ReactNode }) =>
    createElement("div", null, trigger, children)
}));
vi.mock("@/components/new-accounting-account-dialog", () => ({ NewAccountingAccountDialog: () => null }));

import { getProposalAccountCandidates, TransactionConceptsClient } from "../src/app/(dashboard)/accounting/concepts/concepts-client";
import TransactionConceptsPage from "../src/app/(dashboard)/accounting/concepts/page";

describe("TransactionConceptsClient", () => {
  it("derives proposal candidates from current props and keeps a new account only until props catch up", () => {
    const newlyCreated = { id: "account-new", code: "6102", name: "Comisiones varias" };

    expect(getProposalAccountCandidates([], null, newlyCreated)).toEqual([newlyCreated]);
    expect(getProposalAccountCandidates([newlyCreated], null, newlyCreated)).toEqual([newlyCreated]);
    expect(getProposalAccountCandidates([newlyCreated], newlyCreated.id, newlyCreated)).toEqual([]);
  });

  it("offers inline account creation and proposal when no account candidates exist", () => {
    const html = renderToStaticMarkup(withRole("owner", createElement(TransactionConceptsClient, {
      concepts: [{
        id: "concept-empty",
        name: "Comisiones varias",
        scope: "banco",
        direction: "salida",
        account_id: null,
        is_active: true
      }],
      accounts: []
    })));

    expect(html).toContain("Proponer cuenta");
    expect(html).toContain("No hay cuentas candidatas. Crea una para proponerla.");
    expect(html).toContain("Nueva");
    expect(html).toContain("Selecciona una cuenta");
  });

  it("shows the catalog to finance viewers without write actions unless designated approver", () => {
    const html = renderToStaticMarkup(withRole("viewer", createElement(TransactionConceptsClient, {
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
    })));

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
    const html = renderToStaticMarkup(withRole("owner", createElement(TransactionConceptsClient, {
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
    })));

    expect(html).toContain("Revisar");
    expect(html).toContain("Cargar conceptos sugeridos");
    expect(html).toContain("Contador designado");
    expect(html).toContain("Revocar");
  });
});

describe("TransactionConceptsPage", () => {
  it("shows an accessible generic error and no partial approval state if proposals fail", async () => {
    requireActiveDealerMock.mockResolvedValue({
      profile: { role: "owner", id: "owner-1", dealer_id: "dealer-1" }
    });
    const results = {
      transaction_concepts: { data: [{ id: "concept-1", name: "Concepto parcial" }], error: null },
      accounting_accounts: { data: [], error: null },
      transaction_concept_proposals: { data: null, error: { message: "internal database detail" } },
      transaction_concept_approvers: { data: [], error: null },
      profiles: { data: [], error: null }
    };
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: keyof typeof results) => {
        const query = {
          select: () => query,
          eq: () => query,
          order: () => query,
          then: (resolve: (result: (typeof results)[typeof table]) => unknown, reject: (reason: unknown) => unknown) =>
            Promise.resolve(results[table]).then(resolve, reject)
        };
        return query;
      }
    });

    const page = await TransactionConceptsPage();
    const html = renderToStaticMarkup(page);

    expect(html).toContain('role="alert"');
    expect(html).toContain("No se pudieron cargar los datos de aprobación de conceptos contables.");
    expect(html).not.toContain("Concepto parcial");
    expect(html).not.toContain("internal database detail");
    expect(html).not.toContain("Propuestas pendientes");
  });
});
