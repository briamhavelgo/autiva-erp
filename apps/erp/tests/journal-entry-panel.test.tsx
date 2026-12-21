import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, createSupabaseServerClientMock, canViewModuleMock, canEditModuleMock, fetchJournalEntriesMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  canViewModuleMock: vi.fn(),
  canEditModuleMock: vi.fn(),
  fetchJournalEntriesMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@/lib/user-permissions", () => ({
  getPermissions: async () => new Set<string>([
    ...(canViewModuleMock() ? ["accounting.view"] : []),
    ...(canEditModuleMock() ? ["accounting.event_recovery"] : [])
  ])
}));
vi.mock("@/lib/journal-query", () => ({ fetchJournalEntriesForSources: fetchJournalEntriesMock, accountingFailureMessage: (reason: string) => `Motivo seguro: ${reason}` }));
vi.mock("@/lib/format", () => ({ fmtDate: (date: string) => date, fmtMoneyDecimal: (amount: number, currency: string) => `${currency} ${amount}` }));
vi.mock("next/link", () => ({ default: (props: Record<string, unknown>) => <a {...props} /> }));
vi.mock("@/components/accounting/retry-accounting-event-button", () => ({
  RetryAccountingEventButton: (props: Record<string, unknown>) => <button data-event={props.eventId} />
}));

import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";

const entry = {
  id: "entry-1",
  entryNo: 42,
  entryDate: "2026-12-01",
  description: "Factura de venta",
  status: "posted",
  sourceType: "invoice_revenue",
  sourceId: "invoice-1",
  lines: [
    { id: "line-1", accountId: "cash", accountCode: "1101", accountName: "Caja", debitCents: 12500, creditCents: 0, originalDebitCents: 12500, originalCreditCents: 0, currency: "DOP", memo: null },
    { id: "line-2", accountId: "income", accountCode: "4101", accountName: "Ingresos", debitCents: 0, creditCents: 12500, originalDebitCents: 0, originalCreditCents: 12500, currency: "DOP", memo: null }
  ]
};

function treeText(value: unknown): string {
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(treeText).join(" ");
  if (typeof value === "object" && "props" in value) return treeText((value as { props: { children?: unknown } }).props.children);
  return "";
}

function treeElements(value: unknown): Array<{ type: unknown; props: Record<string, unknown> }> {
  if (Array.isArray(value)) return value.flatMap(treeElements);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const element = value as { type: unknown; props: Record<string, unknown> };
  return [element, ...treeElements(element.props.children)];
}

describe("JournalEntryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-a" } });
    createSupabaseServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => {
          const query = {
            eq: () => query,
            maybeSingle: async () => ({ data: { base_currency: "DOP" }, error: null })
          };
          return query;
        }
      })
    });
    canViewModuleMock.mockReturnValue(true);
    canEditModuleMock.mockReturnValue(true);
    fetchJournalEntriesMock.mockResolvedValue([{ entries: [entry], reversalOf: null, events: [] }]);
  });

  it("muestra líneas, débitos, créditos y enlace exacto al asiento", async () => {
    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });

    const text = treeText(panel);
    expect(text).toContain("Caja");
    expect(text).toContain("Ingresos");
    expect(text).toContain("Débito");
    expect(text).toContain("Crédito");
    expect(text).toContain("Total débitos");
    expect(text).toContain("Total créditos");
    expect(treeElements(panel).some((element) =>
      element.props.href === "/accounting/journal?entry_id=entry-1"
    )).toBe(true);
  });

  it.each(["petty_cash_disbursement", "petty_cash_replenishment"])("muestra el asiento de caja chica (%s)", async (sourceType) => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [{ ...entry, sourceType, sourceId: "petty-1" }],
      reversalOf: null,
      events: []
    }]);
    const panel = await JournalEntryPanel({
      sources: [{ sourceType, sourceId: "petty-1" }],
      journalHref: "/accounting/journal"
    });

    expect(panel).not.toBeNull();
    expect(treeText(panel)).toContain("Asiento contable");
  });

  it("muestra el asiento de un movimiento manual de banco o caja (cargo o crédito bancario)", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [{ ...entry, sourceType: "manual_transaction", sourceId: "transaction-1" }],
      reversalOf: null,
      events: []
    }]);
    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "manual_transaction", sourceId: "transaction-1" }],
      journalHref: "/accounting/journal"
    });

    expect(panel).not.toBeNull();
    expect(fetchJournalEntriesMock).toHaveBeenCalledTimes(1);
    expect(treeText(panel)).toContain("Asiento contable");
    expect(treeText(panel)).toContain("Total débitos");
  });

  it("muestra el n├║mero y la fecha del asiento, no su identificador interno", async () => {
    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("2026-12-01");
    expect(treeText(panel)).toContain("# 42");
    expect(treeText(panel)).not.toContain("entry-1");
  });

  it("muestra importe original en USD y base DOP sin recalcular la tasa", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [{
        ...entry,
        lines: [{
          id: "line-usd", accountId: "cash", accountCode: "1101", accountName: "Caja",
          debitCents: 580000, creditCents: 0, originalDebitCents: 10000, originalCreditCents: 0,
          currency: "USD", memo: null
        }]
      }],
      reversalOf: null,
      events: []
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("USD");
    expect(treeText(panel)).toContain("DOP");
    expect(treeText(panel)).toContain("100");
    expect(treeText(panel)).toContain("5800");
  });

  it("muestra estado pendiente y fallido separado por tipo de evento", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [],
      reversalOf: null,
      events: [
        { id: "event-original", eventType: "sale_credit", status: "pending", attempts: 0 },
        { id: "event-reversal", eventType: "source_reversal", status: "failed", attempts: 2 }
      ]
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal?entry_id=entry-1"
    });
    const text = treeText(panel);

    expect(text).toContain("Pendiente de contabilizar");
    expect(text).toContain("No se pudo contabilizar");
    expect(text).toContain("Venta a crédito");
    expect(text).toContain("Reverso");
    expect(treeElements(panel).filter((element) => element.props.eventId)).toEqual([
      expect.objectContaining({ props: expect.objectContaining({ eventId: "event-reversal" }) })
    ]);
  });

  it("muestra superseded como reemplazado por factura sin ofrecer retry", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [],
      reversalOf: null,
      events: [{ id: "event-replaced", eventType: "vehicle_cost_capitalized", status: "superseded", attempts: 2 }]
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "component-1" }],
      journalHref: "/accounting/journal"
    });
    const text = treeText(panel);

    expect(text).toContain("Reemplazado por factura");
    expect(text).not.toContain("Pendiente de contabilizar");
    expect(treeElements(panel).some((element) => element.props.eventId === "event-replaced")).toBe(false);
  });

  it("muestra estado vacío solo cuando todos los orígenes válidos carecen de asiento y evento", async () => {
    fetchJournalEntriesMock.mockResolvedValue([
      { entries: [], reversalOf: null, events: [] },
      { entries: [], reversalOf: null, events: [] }
    ]);

    const panel = await JournalEntryPanel({
      sources: [
        { sourceType: "invoice_revenue", sourceId: "invoice-1" },
        { sourceType: "invoice_cost", sourceId: "invoice-1" }
      ],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("No hay asiento contable registrado");
    expect(treeText(panel)).not.toContain("Pendiente");
  });

  it("omite el estado vacío por origen cuando otro origen sí contiene evento", async () => {
    fetchJournalEntriesMock.mockResolvedValue([
      { entries: [], reversalOf: null, events: [] },
      { entries: [], reversalOf: null, events: [{ id: "event-existing", eventType: "cost_of_sale", status: "pending", attempts: 0 }] }
    ]);

    const panel = await JournalEntryPanel({
      sources: [
        { sourceType: "invoice_revenue", sourceId: "invoice-1" },
        { sourceType: "invoice_cost", sourceId: "invoice-1" }
      ],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("Pendiente de contabilizar");
    expect(treeText(panel)).not.toContain("No hay asiento contable registrado");
    expect(treeElements(panel).filter((element) => element.type === "section")).toHaveLength(1);
  });

  it("permite ver el estado al rol viewer pero oculta la acción de retry", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "viewer", dealer_id: "dealer-a" } });
    canEditModuleMock.mockReturnValue(false);
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [],
      reversalOf: null,
      events: [{ id: "event-failed", eventType: "sale_credit", status: "failed", attempts: 2 }]
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("No se pudo contabilizar");
    expect(treeElements(panel).some((element) => element.props.eventId === "event-failed")).toBe(false);
  });

  it("muestra reversos en el bloque del origen", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [
        { ...entry, status: "reversed", description: "Factura original" },
        { ...entry, id: "entry-reversal", sourceType: "invoice_revenue:reversal", status: "posted", description: "Contraasiento" }
      ],
      reversalOf: "entry-reversal",
      events: []
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal?entry_id=entry-1"
    });

    expect(treeText(panel)).toContain("Reverso");
    const articles = treeElements(panel).filter((element) => element.type === "article");
    expect(treeText(articles[0])).toContain("Reversado");
    expect(treeText(articles[1])).toContain("Reverso");
    expect(treeElements(panel).some((element) =>
      element.props.href === "/accounting/journal?entry_id=entry-reversal"
    )).toBe(true);
  });

  it("no presenta un reverso procesado sin asiento como contabilización real", async () => {
    fetchJournalEntriesMock.mockResolvedValue([{
      entries: [],
      reversalOf: null,
      events: [{ id: "event-noop-reversal", eventType: "source_reversal", status: "processed", attempts: 1 }]
    }]);

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });

    expect(treeText(panel)).toContain("Sin asiento que reversar");
    expect(treeText(panel)).not.toContain("Contabilizado");
  });

  it("comprueba permiso antes de consultar y descarta fuentes inválidas", async () => {
    canViewModuleMock.mockReturnValue(false);
    const denied = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });
    expect(denied).toBeNull();
    expect(fetchJournalEntriesMock).not.toHaveBeenCalled();

    canViewModuleMock.mockReturnValue(true);
    await JournalEntryPanel({
      sources: [
        { sourceType: "", sourceId: "invoice-1" },
        { sourceType: "invoice_revenue", sourceId: "" },
        null as unknown as { sourceType: string; sourceId: string },
        { sourceType: "unknown_origin", sourceId: "invoice-1" }
      ],
      journalHref: "/accounting/journal"
    });
    expect(fetchJournalEntriesMock).not.toHaveBeenCalled();
  });

  it("muestra aviso genérico si falla la lectura posterior al gate, sin parecer ausencia de asiento ni filtrar el error", async () => {
    fetchJournalEntriesMock.mockRejectedValue(new Error("SECRET last_error: fallo SQL interno"));

    const panel = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });
    const text = treeText(panel);

    expect(text).toContain("No se pudo consultar la información contable en este momento.");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("Sin asiento");
    expect(text).toContain("Asiento contable");
  });
});
