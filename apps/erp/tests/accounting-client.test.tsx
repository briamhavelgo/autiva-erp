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

describe("AccountingClient", () => {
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
