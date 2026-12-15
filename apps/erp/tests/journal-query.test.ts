import { describe, expect, it } from "vitest";
import { fetchJournalEntriesForSources, fetchJournalPage, fetchLedgerData, accountingFailureMessage, accountingFailureReason } from "@/lib/journal-query";

type Row = Record<string, unknown>;

function fakeSupabase(tables: Record<string, Row[]>) {
  type Filter = (row: Row) => boolean;
  type Builder = {
    select: (...args: unknown[]) => Builder;
    eq: (column: string, value: unknown) => Builder;
    in: (column: string, values: unknown[]) => Builder;
    gte: (column: string, value: unknown) => Builder;
    lte: (column: string, value: unknown) => Builder;
    order: (...args: unknown[]) => Builder;
    range: (first: number, last: number) => Builder;
    then: (
      resolve: (value: { data: Row[]; count: number; error: null }) => unknown,
      reject?: (reason: unknown) => unknown
    ) => unknown;
  };

  const valueAt = (row: Row, path: string): unknown => path.split(".").reduce<unknown>((value, key) => {
    const object = Array.isArray(value) ? value[0] : value;
    return object && typeof object === "object" ? (object as Row)[key] : undefined;
  }, row);

  return {
    from(table: string) {
      const filters: Filter[] = [];
      let start = 0;
      let end = Number.MAX_SAFE_INTEGER;
      const builder: Builder = {
        select() { return builder; },
        eq(column, value) {
          filters.push((row) => valueAt(row, column) === value);
          return builder;
        },
        in(column, values) {
          filters.push((row) => values.includes(valueAt(row, column)));
          return builder;
        },
        gte(column, value) {
          filters.push((row) => String(valueAt(row, column)) >= String(value));
          return builder;
        },
        lte(column, value) {
          filters.push((row) => String(valueAt(row, column)) <= String(value));
          return builder;
        },
        order() { return builder; },
        range(first, last) {
          start = first;
          end = last;
          return builder;
        },
        then(resolve, reject) {
          const selected = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
          return Promise.resolve({
            data: selected.slice(start, end + 1),
            count: selected.length,
            error: null
          }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

describe("consultas del diario y mayor", () => {
  it("usa la fecha contable, incluye ambos límites y deja fuera del saldo inicial lo anterior y posterior al rango", async () => {
    const supabase = fakeSupabase({
      journal_lines: [
        { id: "line-before", entry_id: "entry-before", dealer_id: "dealer-a", account_id: "cash", base_debit: 50, base_credit: 0, journal_entries: { entry_date: "2026-11-09", description: "Antes", status: "posted", source_type: "manual", source_id: null } },
        { id: "line-from", entry_id: "entry-from", dealer_id: "dealer-a", account_id: "cash", base_debit: 10, base_credit: 0, journal_entries: [{ entry_date: "2026-11-10", description: "Desde", status: "posted", source_type: "invoice_revenue", source_id: "invoice-1" }] },
        { id: "line-to", entry_id: "entry-to", dealer_id: "dealer-a", account_id: "cash", base_debit: 0, base_credit: 5, journal_entries: { entry_date: "2026-11-20", description: "Hasta", status: "reversed", source_type: "manual", source_id: null } },
        { id: "line-after", entry_id: "entry-after", dealer_id: "dealer-a", account_id: "cash", base_debit: 100, base_credit: 0, journal_entries: { entry_date: "2026-11-21", description: "Después", status: "posted", source_type: "manual", source_id: null } }
      ]
    });

    const data = await fetchLedgerData(supabase as never, "dealer-a", "cash", {
      from: "2026-11-10",
      to: "2026-11-20"
    });

    expect(data.priorDebitCents).toBe(5000);
    expect(data.priorCreditCents).toBe(0);
    expect(data.lines.map(({ entryDate }) => entryDate)).toEqual(["2026-11-10", "2026-11-20"]);
    expect(data.lines.map(({ description }) => description)).toEqual(["Desde", "Hasta"]);
  });

  it("aplica filtros combinados y resuelve una factura invoice_revenue a su venta sin depender de compras o transferencias", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-in-range", dealer_id: "dealer-a", entry_date: "2026-11-10", description: "Factura", status: "posted", source_type: "invoice_revenue", source_id: "invoice-1" },
        { id: "entry-before", dealer_id: "dealer-a", entry_date: "2026-11-09", description: "Anterior", status: "posted", source_type: "invoice_revenue", source_id: "invoice-2" },
        { id: "entry-other-source", dealer_id: "dealer-a", entry_date: "2026-11-15", description: "Otro origen", status: "posted", source_type: "invoice_cost", source_id: "invoice-3" },
        { id: "entry-other-dealer", dealer_id: "dealer-b", entry_date: "2026-11-15", description: "Otro dealer", status: "posted", source_type: "invoice_revenue", source_id: "invoice-4" }
      ],
      journal_lines: [
        { id: "line-1", dealer_id: "dealer-a", entry_id: "entry-in-range", account_id: "cash", base_debit: 100, base_credit: 0, currency: "DOP", memo: null, accounting_accounts: { code: "1101", name: "Caja" } }
      ],
      invoices: [
        { id: "invoice-1", dealer_id: "dealer-a", order_id: "sale-1", invoice_no: "B0100000001" }
      ],
      sale_orders: [
        { id: "sale-1", dealer_id: "dealer-a", order_no: "OV-00008", vehicle_id: null }
      ]
    });

    const result = await fetchJournalPage(supabase as never, "dealer-a", {
      from: "2026-11-10",
      to: "2026-11-20",
      sourceType: "invoice_revenue"
    }, 1);

    expect(result.total).toBe(1);
    expect(result.entries).toMatchObject([
      {
        id: "entry-in-range",
        sourceType: "invoice_revenue",
        sourceId: "invoice-1",
        lines: [{ accountId: "cash", debitCents: 10000, accountCode: "1101", accountName: "Caja" }]
      }
    ]);
    expect(result.sources.get("invoice_revenue:invoice-1")).toEqual({
      orderId: "sale-1",
      orderNo: "OV-00008",
      vehicleId: null,
      vehicleLabel: null,
      reference: "B0100000001"
    });
  });

  it("fetchJournalEntriesForSources devuelve las dos fuentes de una factura y sus líneas", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-revenue", dealer_id: "dealer-a", source_type: "invoice_revenue", source_id: "invoice-1", entry_date: "2026-11-10", description: "Ingreso", status: "posted", reversal_of: null },
        { id: "entry-cost", dealer_id: "dealer-a", source_type: "invoice_cost", source_id: "invoice-1", entry_date: "2026-11-10", description: "Costo", status: "posted", reversal_of: null }
      ],
      journal_lines: [
        { id: "line-revenue", dealer_id: "dealer-a", entry_id: "entry-revenue", account_id: "cash", base_debit: 10, base_credit: 0, currency: "DOP", memo: null, accounting_accounts: { code: "1101", name: "Caja" } },
        { id: "line-cost", dealer_id: "dealer-a", entry_id: "entry-cost", account_id: "inventory", base_debit: 0, base_credit: 5, currency: "DOP", memo: "Costo", accounting_accounts: { code: "5101", name: "Inventario" } }
      ]
    });

    const result = await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "invoice_revenue", sourceId: "invoice-1" },
      { sourceType: "invoice_cost", sourceId: "invoice-1" }
    ]);

    expect(result.map(({ entries }) => entries)).toMatchObject([
      [{ id: "entry-revenue", lines: [{ debitCents: 1000, accountCode: "1101", accountName: "Caja" }] }],
      [{ id: "entry-cost", lines: [{ creditCents: 500, accountCode: "5101", accountName: "Inventario" }] }]
    ]);
  });

  it("conserva el importe original y la conversi├│n base ya registrada para una l├¡nea en moneda extranjera", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-usd", dealer_id: "dealer-a", source_type: "invoice_revenue", source_id: "invoice-usd", entry_date: "2026-12-01", description: "Factura USD", status: "posted", reversal_of: null }
      ],
      journal_lines: [
        { id: "line-usd", dealer_id: "dealer-a", entry_id: "entry-usd", account_id: "cash", debit: 100, credit: 0, currency: "USD", base_debit: 5800, base_credit: 0, memo: null, accounting_accounts: { code: "1101", name: "Caja" } }
      ]
    });

    const result = await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "invoice_revenue", sourceId: "invoice-usd" }
    ]);

    expect(result[0]?.entries[0]?.lines[0]).toMatchObject({
      currency: "USD",
      debitCents: 580000,
      originalDebitCents: 10000,
      originalCreditCents: 0
    });
  });

  it("fetchJournalEntriesForSources asocia el reverso por reversal_of", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-original", dealer_id: "dealer-a", source_type: "invoice_revenue", source_id: "invoice-1", entry_date: "2026-11-10", description: "Ingreso", status: "posted", reversal_of: null },
        { id: "entry-reversal", dealer_id: "dealer-a", source_type: "invoice_revenue:reversal", source_id: "invoice-1", entry_date: "2026-11-11", description: "Reverso", status: "posted", reversal_of: "entry-original" }
      ]
    });

    const result = (await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "invoice_revenue", sourceId: "invoice-1" }
    ]))[0]!;

    expect(result.entries.map((entry) => entry.id)).toEqual(["entry-original", "entry-reversal"]);
    expect(result.reversalOf).toBe("entry-reversal");
  });

  it("fetchJournalEntriesForSources no mezcla IDs con source_type distinto ni otro dealer", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-match", dealer_id: "dealer-a", source_type: "invoice_revenue", source_id: "shared-id", entry_date: "2026-11-10", description: "Coincide", status: "posted", reversal_of: null },
        { id: "entry-other-type", dealer_id: "dealer-a", source_type: "invoice_cost", source_id: "shared-id", entry_date: "2026-11-10", description: "Otro tipo", status: "posted", reversal_of: null },
        { id: "entry-other-dealer", dealer_id: "dealer-b", source_type: "invoice_revenue", source_id: "shared-id", entry_date: "2026-11-10", description: "Otro dealer", status: "posted", reversal_of: null }
      ]
    });

    const result = (await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "invoice_revenue", sourceId: "shared-id" }
    ]))[0]!;

    expect(result.entries.map((entry) => entry.id)).toEqual(["entry-match"]);
  });

  it("fetchJournalEntriesForSources devuelve estado pending/failed sin error crudo", async () => {
    const supabase = fakeSupabase({
      accounting_event_outbox: [
        { id: "event-pending", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "pending", attempts: 0, last_error: null },
        { id: "event-failed", dealer_id: "dealer-a", event_type: "cost_of_sale", source_type: "invoice_cost", source_id: "invoice-1", status: "failed", attempts: 3, last_error: "SQL: sensitive database detail" }
      ]
    });

    const result = await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "invoice_revenue", sourceId: "invoice-1" },
      { sourceType: "invoice_cost", sourceId: "invoice-1" }
    ]);

    expect(result.map(({ events }) => events)).toEqual([
      [{ id: "event-pending", eventType: "sale_credit", status: "pending", attempts: 0, failureReason: null }],
      [{ id: "event-failed", eventType: "cost_of_sale", status: "failed", attempts: 3, failureReason: "unknown" }]
    ]);
    expect(JSON.stringify(result)).not.toContain("sensitive database detail");
  });

  it("conserva superseded como estado terminal distinto de pending y failed", async () => {
    const result = await fetchJournalEntriesForSources(fakeSupabase({
      accounting_event_outbox: [
        { id: "event-replaced", dealer_id: "dealer-a", event_type: "vehicle_cost_capitalized", source_type: "vehicle_cost_component", source_id: "component-1", status: "superseded", attempts: 2, last_error: null },
        { id: "event-failed", dealer_id: "dealer-a", event_type: "vehicle_cost_capitalized", source_type: "vehicle_cost_component", source_id: "component-2", status: "failed", attempts: 2, last_error: "No hay reglas contables para el evento." }
      ]
    }) as never, "dealer-a", [
      { sourceType: "vehicle_cost_component", sourceId: "component-1" },
      { sourceType: "vehicle_cost_component", sourceId: "component-2" }
    ]);

    expect(result.map(({ events }) => events)).toEqual([
      [{ id: "event-replaced", eventType: "vehicle_cost_capitalized", status: "superseded", attempts: 2, failureReason: null }],
      [{ id: "event-failed", eventType: "vehicle_cost_capitalized", status: "failed", attempts: 2, failureReason: "missing_rule" }]
    ]);
  });

  it("clasifica solo las causas contables permitidas y reserva el fallback para errores desconocidos", async () => {
    const result = await fetchJournalEntriesForSources(fakeSupabase({
      accounting_event_outbox: [
        { id: "event-rule", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, last_error: "No hay reglas contables para el evento sale_credit." },
        { id: "event-account", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, last_error: "El evento usa una cuenta inactiva o no imputable." },
        { id: "event-period", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, last_error: "No hay un período abierto para la fecha del evento." },
        { id: "event-cash", dealer_id: "dealer-a", event_type: "customer_collection", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, last_error: "Falta la cuenta de caja o banco para el evento customer_collection." },
        { id: "event-unknown", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, last_error: "SQL private details" }
      ]
    }) as never, "dealer-a", [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }]);

    expect(result[0]?.events.map(({ failureReason }) => failureReason)).toEqual([
      "missing_cash_account", "missing_rule", "inactive_account", "closed_period", "unknown"
    ]);
    expect(JSON.stringify(result)).not.toContain("SQL private details");
  });

  it("explica cuando falta la cuenta de caja o banco en vez de dar el mensaje genérico", () => {
    const reason = accountingFailureReason("Falta la cuenta de caja o banco para el evento customer_collection.");

    expect(reason).toBe("missing_cash_account");
    expect(accountingFailureMessage(reason)).toContain("Falta la cuenta contable de la caja o del banco");
    expect(accountingFailureMessage(reason)).not.toContain("customer_collection");
    expect(accountingFailureMessage(accountingFailureReason("SQL private details"))).toContain("Revisa la configuración contable y el período");
  });

  it("fetchJournalEntriesForSources conserva eventos original y reverso por tipo, sin depender de su orden", async () => {
    const events = [
      { id: "original-event", dealer_id: "dealer-a", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "processed", attempts: 1, last_error: null },
      { id: "reversal-event", dealer_id: "dealer-a", event_type: "source_reversal", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 2, last_error: "SQL: private detail" },
      { id: "other-dealer-event", dealer_id: "dealer-b", event_type: "source_reversal", source_type: "invoice_revenue", source_id: "invoice-1", status: "pending", attempts: 0, last_error: null }
    ];
    const load = (outbox: Row[]) => fetchJournalEntriesForSources(fakeSupabase({
      journal_entries: [],
      accounting_event_outbox: outbox
    }) as never, "dealer-a", [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }]);

    const forward = (await load(events))[0]!;
    const reverse = (await load([...events].reverse()))[0]!;
    const summarize = (result: typeof forward) => result.events
      .map(({ eventType, status, attempts }) => ({ eventType, status, attempts }));

    expect(summarize(forward)).toEqual([
      { eventType: "sale_credit", status: "processed", attempts: 1 },
      { eventType: "source_reversal", status: "failed", attempts: 2 }
    ]);
    expect(summarize(reverse)).toEqual(summarize(forward));
    expect(JSON.stringify(forward)).not.toContain("private detail");
  });

  it("consulta los orígenes D2 por el par exacto de movimiento y transferencia, con reverso, tenant y estado", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-transaction", dealer_id: "dealer-a", source_type: "manual_transaction", source_id: "transaction-101", entry_date: "2026-11-10", description: "Movimiento", status: "reversed", reversal_of: null },
        { id: "entry-transaction-reversal", dealer_id: "dealer-a", source_type: "manual_transaction:reversal", source_id: "transaction-101", entry_date: "2026-11-11", description: "Reverso movimiento", status: "posted", reversal_of: "entry-transaction" },
        { id: "entry-transfer", dealer_id: "dealer-a", source_type: "transaction_transfer", source_id: "transfer-group-22", entry_date: "2026-11-12", description: "Transferencia", status: "posted", reversal_of: null },
        { id: "entry-transfer-id-not-group", dealer_id: "dealer-a", source_type: "transaction_transfer", source_id: "transaction-101", entry_date: "2026-11-12", description: "ID de movimiento no es grupo", status: "posted", reversal_of: null },
        { id: "entry-wrong-type", dealer_id: "dealer-a", source_type: "manual_transaction", source_id: "transfer-group-22", entry_date: "2026-11-12", description: "Tipo no coincide", status: "posted", reversal_of: null },
        { id: "entry-other-dealer", dealer_id: "dealer-b", source_type: "manual_transaction", source_id: "transaction-101", entry_date: "2026-11-10", description: "Otro dealer", status: "posted", reversal_of: null }
      ],
      accounting_event_outbox: [
        { id: "event-transaction", dealer_id: "dealer-a", event_type: "manual_transaction", source_type: "manual_transaction", source_id: "transaction-101", status: "processed", attempts: 1, last_error: null },
        { id: "event-transfer", dealer_id: "dealer-a", event_type: "transaction_transfer", source_type: "transaction_transfer", source_id: "transfer-group-22", status: "failed", attempts: 2, last_error: "SQL: private detail" },
        { id: "event-other-dealer", dealer_id: "dealer-b", event_type: "manual_transaction", source_type: "manual_transaction", source_id: "transaction-101", status: "pending", attempts: 0, last_error: null },
        { id: "event-wrong-type", dealer_id: "dealer-a", event_type: "manual_transaction", source_type: "manual_transaction", source_id: "transfer-group-22", status: "pending", attempts: 0, last_error: null }
      ]
    });

    const result = await fetchJournalEntriesForSources(supabase as never, "dealer-a", [
      { sourceType: "manual_transaction", sourceId: "transaction-101" },
      { sourceType: "transaction_transfer", sourceId: "transfer-group-22" }
    ]);

    expect(result.map(({ entries }) => entries.map(({ id }) => id))).toEqual([
      ["entry-transaction", "entry-transaction-reversal"],
      ["entry-transfer"]
    ]);
    expect(result.map(({ reversalOf }) => reversalOf)).toEqual(["entry-transaction-reversal", null]);
    expect(result.map(({ events }) => events)).toEqual([
      [{ id: "event-transaction", eventType: "manual_transaction", status: "processed", attempts: 1, failureReason: null }],
      [{ id: "event-transfer", eventType: "transaction_transfer", status: "failed", attempts: 2, failureReason: "unknown" }]
    ]);
    expect(JSON.stringify(result)).not.toContain("private detail");
  });

  it("fetchJournalPage filtra por entryId exacto", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-1", dealer_id: "dealer-a", entry_date: "2026-11-10", description: "Exacto", status: "posted", source_type: null, source_id: null },
        { id: "entry-10", dealer_id: "dealer-a", entry_date: "2026-11-10", description: "Parecido", status: "posted", source_type: null, source_id: null }
      ]
    });

    const result = await fetchJournalPage(supabase as never, "dealer-a", { entryId: "entry-1" }, 1);

    expect(result.entries.map((entry) => entry.id)).toEqual(["entry-1"]);
    expect(result.total).toBe(1);
  });
});
