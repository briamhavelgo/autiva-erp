import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0 }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: <T,>(initial: T | (() => T)): [T, (value: T | ((current: T) => T)) => void] => {
      const index = hookState.cursor++;
      if (!(index in hookState.values)) {
        hookState.values[index] = typeof initial === "function" ? (initial as () => T)() : initial;
      }
      return [
        hookState.values[index] as T,
        (value) => {
          const current = hookState.values[index] as T;
          hookState.values[index] = typeof value === "function" ? (value as (current: T) => T)(current) : value;
        }
      ];
    }
  };
});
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
    openingBalanceCents: 0,
    closingBookBalance: 0,
    currentBookBalance: 0,
    statementBalance: null,
    inTransit: 0,
    inTransitCents: 0,
    priorInTransitCents: 0,
    depositsInTransitCents: 0,
    outstandingChecksCents: 0,
    reconciledCount: 0,
    conflictCount: 1,
    currency: "DOP"
  },
  differenceCents: null,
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

  it("muestra el saldo inicial y el monto en tránsito, no solo el conteo (#277)", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: true,
      conflictGroups: [],
      summary: {
        ...props.summary,
        openingBalanceCents: 2_330_000_00,
        inTransit: 2,
        inTransitCents: 325_000_00,
        priorInTransitCents: -1_500_25
      }
    }));
    expect(html).toContain("Saldo inicial");
    expect(html).toMatch(/RD\$2[.,]330[.,]000[.,]00/);
    expect(html).toMatch(/RD\$325[.,]000[.,]00/);
    expect(html).toContain("2 sin vínculo en el mes");
    expect(html).toContain("-RD$1,500.25");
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

describe("BankReconciliationClient cutoff and prior transit", () => {
  it("shows the selected summary cutoff and separates prior transit as current status", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: false,
      conflictGroups: [],
      cutoffDate: "2026-06-12",
      priorInTransit: [{
        id: "prior-1",
        date: "2026-05-31",
        type: "expense",
        amount: 25,
        counterparty: "Proveedor previo"
      }]
    }));

    expect(html).toContain('id="summary_cutoff_date"');
    expect(html).toContain('value="2026-06-12"');
    expect(html).toContain("anterior (estado vigente)");
    expect(html).toContain("Proveedor previo");
    expect(html).toContain("2026-05-31");
  });

  it("updates the month bounds and cutoff without submitting or replacing other filter values", () => {
    hookState.values = [];
    hookState.cursor = 0;
    let tree = BankReconciliationClient({ ...props, canEdit: false, conflictGroups: [] });
    const find = (node: unknown, id: string): { props: Record<string, unknown> } | undefined => {
      if (!node || typeof node !== "object") return;
      const element = node as { props?: Record<string, unknown> };
      if (element.props?.id === id) return element as { props: Record<string, unknown> };
      const children = element.props?.children;
      for (const child of Array.isArray(children) ? children : [children]) {
        const found = find(child, id);
        if (found) return found;
      }
    };

    const monthInput = find(tree, "month")!;
    (monthInput.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: "2026-02" } });
    hookState.cursor = 0;
    tree = BankReconciliationClient({ ...props, canEdit: false, conflictGroups: [] });
    const updatedMonthInput = find(tree, "month")!;
    const cutoffInput = find(tree, "summary_cutoff_date")!;
    expect(updatedMonthInput.props.value).toBe("2026-02");
    expect(cutoffInput.props.min).toBe("2026-02-01");
    expect(cutoffInput.props.max).toBe("2026-02-28");
    expect(cutoffInput.props.value).toBe("2026-02-28");
    expect(find(tree, "days")?.props.defaultValue).toBe(3);
    expect(find(tree, "amount_tol")?.props.defaultValue).toBe("0.00");
  });
});

describe("BankReconciliationClient closing balance", () => {
  it("clears a prefetched balance when the closing date changes", () => {
    hookState.values = [];
    hookState.cursor = 0;
    let tree = BankReconciliationClient({
      ...props,
      canEdit: true,
      selectedAccountId: "acc-1",
      cutoffDate: "2026-06-12",
      summary: { ...props.summary, statementBalance: 987.65 },
      reconciliation: { status: "open", cutoffDate: "2026-06-12", statementBalanceCents: null, reopenReason: null }
    });
    const find = (node: unknown, id: string): { props: Record<string, unknown> } | undefined => {
      if (!node || typeof node !== "object") return;
      const element = node as { props?: Record<string, unknown> };
      if (element.props?.id === id) return element as { props: Record<string, unknown> };
      const children = element.props?.children;
      for (const child of Array.isArray(children) ? children : [children]) {
        const found = find(child, id);
        if (found) return found;
      }
    };

    const prefetchedBalance = find(tree, "statement_balance")!;
    expect(prefetchedBalance.props.value ?? prefetchedBalance.props.defaultValue).toBe("987.65");
    (find(tree, "cutoff_date")?.props.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "2026-06-13" }
    });
    hookState.cursor = 0;
    tree = BankReconciliationClient({
      ...props,
      canEdit: true,
      selectedAccountId: "acc-1",
      cutoffDate: "2026-06-12",
      summary: { ...props.summary, statementBalance: 987.65 },
      reconciliation: { status: "open", cutoffDate: "2026-06-12", statementBalanceCents: null, reopenReason: null }
    });
    const balanceInput = find(tree, "statement_balance")!;
    expect(find(tree, "cutoff_date")?.props.value).toBe("2026-06-13");
    expect(balanceInput.props.value).toBe("");
    expect(balanceInput.props.required).not.toBe(true);
  });

  it("does not prefill a close balance from a different cutoff date", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: true,
      conflictGroups: [],
      selectedAccountId: "acc-1",
      cutoffDate: "2026-06-12",
      summary: { ...props.summary, statementBalance: 987.65 },
      reconciliation: { status: "open", cutoffDate: "2026-06-30", statementBalanceCents: null, reopenReason: null }
    }));
    const closingBalanceInput = html.match(/<input\b[^>]*\bid="statement_balance"[^>]*>/)?.[0];
    expect(closingBalanceInput).toBeDefined();
    expect(closingBalanceInput).toMatch(/\bvalue=""/);
    expect(closingBalanceInput).not.toMatch(/\bvalue="987\.65"/);
  });

  it("shows bank and signed difference as N/D when the bank value is unavailable", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: false,
      conflictGroups: [],
      summary: { ...props.summary, statementBalance: null },
      differenceCents: null
    }));
    expect(html).toContain("Según extracto</p><p class=\"font-semibold\">N/D");
    expect(html).toContain("Diferencia (extracto − libros)</p><p class=\"font-semibold\">N/D");
  });

  it("shows the signed difference in decimal currency", () => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: false,
      conflictGroups: [],
      summary: { ...props.summary, statementBalance: 1000 },
      differenceCents: -125
    }));
    expect(html).toContain("Diferencia (extracto − libros)");
    expect(html).toContain("-RD$1.25");
  });

  it.each([
    [125, "+RD$1.25"],
    [-125, "-RD$1.25"],
    [0, "RD$0.00"]
  ])("labels the difference as extract minus books and formats %i cents", (differenceCents, formattedDifference) => {
    const html = renderToStaticMarkup(createElement(BankReconciliationClient, {
      ...props,
      canEdit: false,
      conflictGroups: [],
      summary: { ...props.summary, statementBalance: 1000 },
      differenceCents
    }));
    expect(html).toContain("Diferencia (extracto − libros)");
    expect(html).toContain(formattedDifference);
  });
});
