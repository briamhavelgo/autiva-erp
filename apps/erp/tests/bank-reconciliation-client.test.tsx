import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ submit: vi.fn(), pending: false })
}));
vi.mock("@/app/(dashboard)/accounting/bank-reconciliation/actions", () => ({
  closeBankReconciliationAction: vi.fn(),
  createBankChargeCreditFromLineAction: vi.fn(),
  discardBankLineAction: vi.fn(),
  importBankStatementAction: vi.fn(),
  matchBankLineAction: vi.fn(),
  reopenBankReconciliationAction: vi.fn(),
  resolveDuplicateBankStatementMatchAction: vi.fn(),
  reverseBankImportAction: vi.fn(),
  unmatchBankLineAction: vi.fn()
}));

import { BankReconciliationClient } from "@/app/(dashboard)/accounting/bank-reconciliation/bank-reconciliation-client";

const props = {
  accounts: [],
  selectedAccountId: "",
  month: "2026-06",
  exportFrom: "2026-06-01",
  exportTo: "2026-06-30",
  summary: {
    closingBookBalance: 0,
    currentBookBalance: 0,
    statementBalance: null,
    inTransit: 0,
    reconciledCount: 0,
    conflictCount: 1,
    currency: "DOP"
  },
  page: 1,
  totalPages: 1,
  totalLines: 0,
  imports: [],
  lines: [],
  conflictGroups: [{
    transactionId: "tx-1",
    transactionLabel: "Pago proveedor",
    lines: [
      { id: "line-1", postedOn: "2026-06-02", reference: "REF-A", importId: "import-a" },
      { id: "line-2", postedOn: "2026-05-28", reference: "REF-B", importId: "import-b" }
    ]
  }]
};

describe("BankReconciliationClient duplicate matches", () => {
  it("offers an explicit keep-link selection to editors and remains read-only for viewers", () => {
    const editable = renderToStaticMarkup(createElement(BankReconciliationClient, { ...props, canEdit: true }));
    expect(editable).toContain('type="radio"');
    expect(editable).toContain("2026-05-28");
    expect(editable).toContain("REF-B");
    expect(editable).toContain("Al conservar este vínculo, las demás líneas del grupo volverán a pendiente.");

    const readOnly = renderToStaticMarkup(createElement(BankReconciliationClient, { ...props, canEdit: false }));
    expect(readOnly).not.toContain('type="radio"');
    expect(readOnly).not.toContain("Conservar vínculo seleccionado");
    expect(readOnly).toContain("Solo lectura: solicita a un usuario con permisos de finanzas que resuelva el conflicto.");
  });
});

describe("BankReconciliationClient importes (H-4)", () => {
  it("muestra los centavos de las líneas y de los saldos en vez de redondear a pesos", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: true,
      conflictGroups: [],
      summary: { ...props.summary, closingBookBalance: 1250.75, currentBookBalance: 1250.75, statementBalance: 99750.32 },
      lines: [{
        id: "line-4",
        postedOn: "2026-06-02",
        description: "CARGO CENTAVOS",
        reference: "REF-4",
        debitCents: 5555,
        creditCents: 0,
        currency: "DOP",
        status: "unmatched",
        reviewNote: null,
        suggestionStatus: "none" as const,
        candidates: []
      }]
    }));
    expect(html).toMatch(/55[.,]55/);
    expect(html).toMatch(/99[.,]750[.,]32/);
    expect(html).toMatch(/1[.,]250[.,]75/);
    expect(html).not.toContain("RD$56<");
  });
});

describe("BankReconciliationClient write controls", () => {
  const writable = {
    ...props,
    conflictGroups: [],
    accounts: [{ id: "acc-1", name: "Banco Popular", currency: "DOP" }],
    imports: [{ id: "imp-1", fileName: "extracto.csv", currency: "DOP", status: "imported", totalLines: 1, importedAt: "2026-06-02", fileSha256: "abc" }],
    lines: [{
      id: "line-9",
      postedOn: "2026-06-02",
      description: "COMISION",
      reference: "REF-9",
      debitCents: 5000,
      creditCents: 0,
      currency: "DOP",
      status: "unmatched",
      reviewNote: null,
      suggestionStatus: "none" as const,
      candidates: [{ id: "tx-9", date: "2026-06-02", note: "Pago", amountCents: 5000 }]
    }],
    concepts: [{ id: "c-1", name: "Comisión", direction: "salida", hasAccount: true }]
  };

  it("muestra importar, revertir, conciliar, descartar y registrar cargo a quien puede escribir", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, { ...writable, canEdit: true }));
    expect(html).toContain("Importar extracto");
    expect(html).toContain("Revertir");
    expect(html).toContain("Conciliar");
    expect(html).toContain("Descartar");
    expect(html).toContain("Registrar cargo");
  });

  it("no muestra ningún formulario de escritura al rol de solo lectura, pero sí las líneas y las importaciones", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, { ...writable, canEdit: false }));
    expect(html).not.toContain("Importar extracto");
    expect(html).not.toContain("Revertir");
    expect(html).not.toContain(">Conciliar<");
    expect(html).not.toContain("Descartar");
    expect(html).not.toContain("Registrar cargo");
    expect(html).not.toContain("Registrar crédito");
    expect(html).toContain("extracto.csv");
    expect(html).toContain("COMISION");
  });
});
