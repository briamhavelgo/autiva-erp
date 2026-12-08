import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountingClient } from "@/app/(dashboard)/accounting/accounting-client";

function renderAccountingClient(role: string) {
  return renderToStaticMarkup(
    <AccountingClient
      accounts={[]}
      periods={[]}
      entries={[]}
      reasons={[]}
      postingRules={[{ id: "rule-1", event_type: "sale_credit", role: "fees_payable", side: "credit", account_id: "account-1" }]}
      accountingEvents={[{ id: "event-1", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, created_at: "2026-01-01" }]}
      failedAccountingEventsCount={1}
      role={role}
    />
  );
}

function entryFrom(sourceType: string | null) {
  return {
    id: "entry-1",
    entry_no: 39,
    entry_date: "2026-12-01",
    description: "Pago a proveedor",
    reason: null,
    document_number: null,
    created_by_name: null,
    status: "posted",
    reversal_of: null,
    source_type: sourceType,
    vehicle_label: null,
    invoice_label: null,
    customer_label: null,
    lines: [{ debit: 2000, credit: 0, currency: "DOP", exchange_rate: null, memo: null, code: "1100", name: "Caja" }]
  };
}

function renderWithEntry(sourceType: string | null) {
  return renderToStaticMarkup(
    <AccountingClient
      accounts={[]}
      periods={[]}
      entries={[entryFrom(sourceType)] as never}
      reasons={[]}
      postingRules={[]}
      accountingEvents={[]}
      failedAccountingEventsCount={0}
      role="finance"
    />
  );
}

describe("AccountingClient", () => {
  it("oculta Reversar en asientos que nacen de un movimiento de Finanzas y explica cómo anularlos", () => {
    for (const sourceType of ["manual_transaction", "transaction_transfer"]) {
      const html = renderWithEntry(sourceType);
      expect(html).not.toContain("Reversar</button>");
      expect(html).toContain("anula el movimiento");
    }
  });

  it("mantiene Reversar en asientos de otro origen", () => {
    const html = renderWithEntry("manual");
    expect(html).toContain("Reversar</button>");
    expect(html).not.toContain("anula el movimiento");
  });

  it("keeps accounting rules and events readable but hides write controls from viewers", () => {
    const html = renderAccountingClient("viewer");

    expect(html).toContain("Venta a crédito");
    expect(html).toContain("Tasas y cargos por pagar");
    expect(html).toContain("Ingreso de factura");
    expect(html).not.toContain("Guardar regla");
    expect(html).not.toContain("Reintentar</button>");
    expect(html).not.toContain("Reintentar fallidos (hasta 25)");
  });

  it("shows retry and rule controls to finance editors", () => {
    const html = renderAccountingClient("finance");

    expect(html).toContain("Guardar regla");
    expect(html).toContain("Reintentar</button>");
    expect(html).toContain("Reintentar fallidos (hasta 25)");
  });
});
