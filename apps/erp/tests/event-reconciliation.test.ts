import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, rpcMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  rpcMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ rpc: rpcMock })
}));

vi.mock("@/lib/user-permissions", async () => {
  const { PERMISSION_KEYS } = await import("@/lib/permission-catalog");
  return { getPermissions: async () => new Set<string>(PERMISSION_KEYS) };
});

import { GET } from "@/app/api/accounting/event-reconciliation/csv/route";
import {
  RECONCILIATION_STATUS,
  RECONCILIATION_STATUSES,
  filterEventReconciliationRows,
  toEventReconciliationCsv,
  type EventReconciliationRow
} from "@/lib/event-reconciliation";

const row: EventReconciliationRow = {
  event_scope: "Venta",
  source_type: "invoice_revenue",
  source_id: "sale-1",
  document_no: '=HYPERLINK("bad")',
  event_date: "2026-11-20",
  currency: "DOP",
  expected_amount: 125,
  posted_amount: 100,
  outbox_status: "processed",
  last_error: null,
  journal_entry_id: "entry-1",
  entry_no: 42,
  vehicle_id: null,
  customer_id: null,
  invoice_id: null,
  reconciliation_status: "amount_mismatch"
};

describe("event reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "viewer" } });
    rpcMock.mockResolvedValue({ data: null, error: { code: "42501" } });
  });

  it("exports all reconciliation columns and neutralizes spreadsheet formulas", () => {
    const csv = toEventReconciliationCsv([row]);

    expect(csv.split("\r\n")[0]).toBe(
      '"Tipo","Documento","Fecha","Moneda","Esperado","Contabilizado","Diferencia","Estado","Error"'
    );
    expect(csv).toContain('"Venta","\'=HYPERLINK(""bad"")","2026-11-20","DOP","125","100","25","Diferencia",""');
  });

  it("keeps the exported money difference to currency precision", () => {
    const csv = toEventReconciliationCsv([{ ...row, expected_amount: 0.3, posted_amount: 0.2 }]);

    expect(csv).toContain('"0.3","0.2","0.1"');
  });

  it("maps each reconciliation status to the requested badge label and color", () => {
    const expected = {
      reconciled: ["Conciliado", "bg-emerald-100 text-emerald-800"],
      pending: ["Pendiente", "bg-amber-100 text-amber-800"],
      amount_mismatch: ["Diferencia", "bg-red-100 text-red-800"],
      failed: ["Fallido", "bg-red-100 text-red-800"],
      missing: ["Sin asiento", "bg-gray-100 text-gray-800"],
      superseded: ["Reemplazado por factura", "bg-gray-100 text-gray-800"]
    } as const;

    for (const status of RECONCILIATION_STATUSES) {
      expect(RECONCILIATION_STATUS[status]).toEqual({ label: expected[status][0], className: expected[status][1] });
      expect(toEventReconciliationCsv([{ ...row, reconciliation_status: status }]).split("\r\n")[1])
        .toContain(`"${expected[status][0]}"`);
    }
  });

  it("preserves the superseded outbox state as its own reconciliation status", () => {
    const superseded = { ...row, outbox_status: "superseded", reconciliation_status: "superseded" };

    expect(filterEventReconciliationRows([superseded], "superseded")).toEqual([superseded]);
    expect(filterEventReconciliationRows([superseded], "pending")).toEqual([]);
    expect(filterEventReconciliationRows([superseded], "missing")).toEqual([]);
    expect(filterEventReconciliationRows([superseded], "failed")).toEqual([]);
    expect(toEventReconciliationCsv([superseded]).split("\r\n")[1]).toContain('"Reemplazado por factura"');
  });

  it("filters rows only for a known status query value", () => {
    expect(filterEventReconciliationRows([row], "amount_mismatch")).toEqual([row]);
    expect(filterEventReconciliationRows([row], "failed")).toEqual([]);
    expect(filterEventReconciliationRows([row], "unknown")).toEqual([row]);
  });

  it("returns a readable forbidden response when the reconciliation RPC denies the role", async () => {
    const response = await GET(new Request("http://localhost/api/accounting/event-reconciliation/csv"));

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("No autorizado para consultar la conciliación");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
