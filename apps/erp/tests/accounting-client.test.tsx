import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountingClient } from "@/app/(dashboard)/accounting/accounting-client";
import { PermissionsProvider } from "@/components/permissions-context";
import { resolvePermissions } from "@/lib/effective-permissions";

const permissionsOf = (role: string) => [...resolvePermissions(role)];

function renderAccountingClient(role: string) {
  return renderToStaticMarkup(
    <PermissionsProvider permissions={permissionsOf(role)}>
    <AccountingClient
      accounts={[]}
      periods={[]}
      entries={[]}
      reasons={[]}
      postingRules={[{ id: "rule-1", event_type: "sale_credit", role: "fees_payable", side: "credit", account_id: "account-1" }]}
      accountingEvents={[{ id: "event-1", event_type: "sale_credit", source_type: "invoice_revenue", source_id: "invoice-1", status: "failed", attempts: 1, created_at: "2026-01-01" }]}
      failedAccountingEventsCount={1}
    />
    </PermissionsProvider>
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

function renderWithEntry(sourceType: string | null, role = "finance") {
  return renderToStaticMarkup(
    <PermissionsProvider permissions={permissionsOf(role)}>
    <AccountingClient
      accounts={[]}
      periods={[]}
      entries={[entryFrom(sourceType)] as never}
      reasons={[]}
      postingRules={[]}
      accountingEvents={[]}
      failedAccountingEventsCount={0}
    />
    </PermissionsProvider>
  );
}

describe("AccountingClient", () => {
  it("muestra eventos superseded como reemplazados, sin pendiente ni reintento, y conserva retry para failed", () => {
    const html = renderToStaticMarkup(
      <PermissionsProvider permissions={permissionsOf("finance")}>
      <AccountingClient
        accounts={[]}
        periods={[]}
        entries={[]}
        reasons={[]}
        postingRules={[]}
        accountingEvents={[
          { id: "replaced", event_type: "vehicle_cost_capitalized", source_type: "vehicle_cost_component", source_id: "component-1", status: "superseded", attempts: 2, created_at: "2026-12-01" },
          { id: "failed", event_type: "vehicle_cost_capitalized", source_type: "vehicle_cost_component", source_id: "component-2", status: "failed", attempts: 2, created_at: "2026-12-01" }
        ]}
        reconciliationRows={[{
          event_scope: "Costo de vehículo", source_type: "vehicle_cost_component", source_id: "component-1",
          document_no: "COST-1", event_date: "2026-12-01", currency: "DOP", expected_amount: 100,
          posted_amount: 0, outbox_status: "superseded", last_error: null, journal_entry_id: null,
          entry_no: null, reconciliation_status: "superseded"
        }]}
        failedAccountingEventsCount={1}
      />
      </PermissionsProvider>
    );

    expect(html).toContain("Reemplazado por factura");
    expect(html).toContain("Eventos fallidos: 1");
    expect(html.match(/Reintentar<\/button>/g)).toHaveLength(1);
    expect(html).toContain("Reintentar el evento fallido");
    expect(html).not.toContain(">Pendiente</span>");
    expect(html.match(/Reemplazado por factura/g)).toHaveLength(2);
  });

  it("oculta Reversar en asientos que nacen de un movimiento de Finanzas y explica cómo anularlos", () => {
    for (const sourceType of ["manual_transaction", "transaction_transfer"]) {
      const html = renderWithEntry(sourceType);
      expect(html).not.toContain("Reversar</button>");
      expect(html).toContain("anula el movimiento");
    }
  });

  it("el viewer no ve Reversar ni la nota de anular en Finanzas", () => {
    for (const sourceType of ["manual_transaction", "manual"]) {
      const html = renderWithEntry(sourceType, "viewer");
      expect(html).not.toContain("Reversar</button>");
      expect(html).not.toContain("anula el movimiento");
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
    expect(html).not.toContain("Reintentar el evento fallido");
  });

  it("shows retry and rule controls to finance editors", () => {
    const html = renderAccountingClient("finance");

    expect(html).toContain("Guardar regla");
    expect(html).toContain("Reintentar</button>");
    expect(html).toContain("Reintentar el evento fallido");
  });
});

describe("AccountingClient: períodos, cuentas y asientos", () => {
  const line = { account_id: "a-1", debit: 100, credit: 0, currency: "DOP", exchange_rate: null, memo: null, code: "1101", name: "Caja General" };
  const entry = (id: string, no: number, status: string) => ({
    id, entry_no: no, entry_date: "2026-12-01", description: `Asiento ${no}`, reason: null, document_number: null,
    created_by_name: "Ana", status, reversal_of: null, vehicle_label: null, invoice_label: null, customer_label: null,
    lines: [line, { ...line, account_id: "a-2", debit: 0, credit: 100, code: "4101", name: "Ingresos" }]
  });

  function render(role: string) {
    return renderToStaticMarkup(
      <PermissionsProvider permissions={permissionsOf(role)}>
      <AccountingClient
        accounts={[
          { id: "a-1", code: "1101", name: "Caja General", type: "asset", is_active: true, is_postable: true, parent_id: null },
          { id: "a-2", code: "4101", name: "Ingresos", type: "income", is_active: true, is_postable: true, parent_id: null }
        ]}
        periods={[{ id: "p-1", name: "2026", starts_on: "2026-01-01", ends_on: "2026-12-31", status: "open" }]}
        entries={[entry("e-draft", 1, "draft"), entry("e-posted", 2, "posted")]}
        reasons={[]}
        postingRules={[]}
        accountingEvents={[]}
        failedAccountingEventsCount={0}
      />
      </PermissionsProvider>
    );
  }

  const writeControls = [
    "Crear período", "Revisar requisitos de cierre", "Crear cuenta", "Desactivar", "Guardar asiento",
    "Contabilizar</button>", "Eliminar</button>", "Clonar</button>", "Reversar</button>"
  ];

  it("a un usuario de solo lectura le muestra los datos pero ninguno de los controles de escritura", () => {
    const html = render("viewer");
    for (const text of ["2026", "1101 · Caja General", "Asiento 1", "Asiento 2", "Abierto"]) expect(html).toContain(text);
    for (const text of writeControls) expect(html, text).not.toContain(text);
    expect(html).not.toContain(">Editar<");
    expect(html).not.toContain("Crea un período abierto");
  });

  it("a finanzas le muestra todos los controles de escritura", () => {
    const html = render("finance");
    for (const text of writeControls) expect(html, text).toContain(text);
    expect(html).toContain(">Editar<");
  });

  it("dirige el cierre mensual al panel de requisitos sin enviar cierre desde contabilidad", () => {
    const html = render("finance");

    expect(html).toContain('href="/accounting/periods#monthly-close"');
    expect(html).toContain("Revisar requisitos de cierre");
    expect(html).not.toContain("Cerrar período");
    expect(html).not.toContain('name="period_id" value="p-1"');
  });
});
