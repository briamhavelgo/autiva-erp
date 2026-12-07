import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  payables: [] as { id: string; status: string; currency: string; supplier_id: string | null }[],
  payablesError: null as { message: string } | null,
  existingBatch: null as { id: string } | null,
  lookupBatch: null as { id: string; record_status: "active" | "voided" } | null,
  batchError: null as { message: string } | null,
  rpc: vi.fn(),
  inIds: [] as string[],
  scopes: [] as { column: string; value: string }[],
  batchScopes: [] as { column: string; value: string }[],
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    from: (table: string) => ({
      select: (columns: string) => table === "supplier_payment_batches" ? (() => {
        const query = {
          eq: (column: string, value: string) => {
            mocks.batchScopes.push({ column, value });
            return query;
          },
          maybeSingle: () => Promise.resolve({
            data: columns.includes("record_status") ? mocks.lookupBatch : mocks.existingBatch,
            error: mocks.batchError
          })
        };
        return query;
      })() : ({
        in: (_column: string, ids: string[]) => {
          mocks.inIds = ids;
          return {
            eq: (column: string, value: string) => {
              mocks.scopes.push({ column, value });
              return Promise.resolve({ data: mocks.payablesError ? null : mocks.payables, error: mocks.payablesError });
            }
          };
        }
      })
    })
  })
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "d1", "u1")
}));
vi.mock("@autiva/ui/components", async () => {
  const { createElement } = await import("react");
  const element = (tag: string) => ({ children, variant, size, asChild, ...props }: Record<string, unknown> & { children?: unknown }) =>
    createElement(tag, props, children as never);
  return {
    Button: element("button"),
    Dialog: element("div"),
    DialogContent: element("div"),
    DialogDescription: element("p"),
    DialogFooter: element("footer"),
    DialogHeader: element("header"),
    DialogTitle: element("h2"),
    DialogTrigger: element("div"),
    Input: element("input"),
    Label: element("label"),
    Select: element("select"),
    SelectContent: element("div"),
    SelectEmpty: element("div"),
    SelectItem: element("option"),
    SelectTrigger: element("button"),
    SelectValue: element("span")
  };
});

import {
  getSupplierBatchAttemptStatusAction,
  registerSupplierBatchPaymentAction,
  voidSupplierBatchAction
} from "@/app/(dashboard)/finance/actions";
import { batchPaymentId } from "@/lib/supplier-payment-batch-ids";
import { RecordSupplierBatchPayment } from "@/app/(dashboard)/finance/finance-forms";
import { loadSupplierBatchAttempt, supplierBatchAttemptStorageKey } from "@/lib/supplier-payment-batch-session";

const BATCH = "11111111-1111-4111-8111-111111111111";
const P1 = "22222222-2222-4222-8222-222222222221";
const P2 = "22222222-2222-4222-8222-222222222222";
const BANK = "33333333-3333-4333-8333-333333333333";
const SUPPLIER = "77777777-7777-4777-8777-777777777777";
const DOC = "55555555-5555-4555-8555-555555555555";

function form(overrides: Record<string, string> = {}, lines?: unknown) {
  const values: Record<string, string> = {
    batch_id: BATCH,
    paid_at: "2026-12-04",
    payment_form: "2",
    transfer_kind: "transfer",
    bank_account_id: BANK,
    exchange_rate: "1",
    reference: "TRF-1",
    note: "Pago de diciembre",
    lines: JSON.stringify(lines ?? [
      { payable_id: P1, amount: 500, document_id: DOC, itbis_retained: 18, isr_retention_type: 1, isr_retained: 2 },
      { payable_id: P2, amount: 250.5 }
    ]),
    ...overrides
  };
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const call = (data: FormData) => (registerSupplierBatchPaymentAction as unknown as (previous: unknown, formData: FormData) => Promise<{ error?: string; success?: string; notWritten?: boolean }>)(null, data);
const callVoid = (data: FormData) => (voidSupplierBatchAction as unknown as (previous: unknown, formData: FormData) => Promise<{ error?: string; success?: string }>)(null, data);
const callBatchStatus = (data: FormData) => (getSupplierBatchAttemptStatusAction as unknown as (previous: unknown, formData: FormData) => Promise<{ error?: string; success?: string }>)(null, data);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.payables = [
    { id: P1, status: "open", currency: "DOP", supplier_id: SUPPLIER },
    { id: P2, status: "open", currency: "DOP", supplier_id: SUPPLIER }
  ];
  mocks.payablesError = null;
  mocks.existingBatch = null;
  mocks.lookupBatch = null;
  mocks.batchError = null;
  mocks.inIds = [];
  mocks.scopes = [];
  mocks.batchScopes = [];
  mocks.rpc.mockResolvedValue({ error: null });
});

describe("registerSupplierBatchPaymentAction", () => {
  it("registra el lote con un solo RPC y sus líneas", async () => {
    const result = await call(form());
    expect(result).toEqual({ success: "Pago registrado: 2 facturas por 750.50 DOP" });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    const [name, args] = mocks.rpc.mock.calls[0]!;
    expect(name).toBe("record_supplier_batch_payment");
    expect(args).toMatchObject({
      p_dealer_id: "d1",
      p_actor_id: "u1",
      p_batch_id: BATCH,
      p_payment_date: "2026-12-04",
      p_method: "transfer",
      p_bank_account_id: BANK,
      p_cash_box_id: null,
      p_reference: "TRF-1",
      p_note: "Pago de diciembre"
    });
    expect(args.p_lines).toEqual([
      {
        payment_id: batchPaymentId(BATCH, P1), payable_id: P1, amount: 500, document_id: DOC, payment_form: 2,
        exchange_rate: 1, itbis_retained: 18, isr_retention_type: 1, isr_retained: 2
      },
      {
        payment_id: batchPaymentId(BATCH, P2), payable_id: P2, amount: 250.5, document_id: null, payment_form: null,
        exchange_rate: null, itbis_retained: 0, isr_retention_type: null, isr_retained: 0
      }
    ]);
    expect(mocks.scopes).toEqual([{ column: "dealer_id", value: "d1" }]);
    expect(mocks.batchScopes).toEqual([{ column: "dealer_id", value: "d1" }, { column: "id", value: BATCH }]);
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entity: "supplier_payment_batch", entityId: BATCH, dealerId: "d1" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
  });

  it("reintentar el mismo envío produce los mismos ids de pago", async () => {
    await call(form());
    await call(form());
    expect(mocks.rpc.mock.calls[0]![1].p_lines).toEqual(mocks.rpc.mock.calls[1]![1].p_lines);
  });

  it("permite que el RPC confirme el retry idéntico si la factura ya quedó pagada", async () => {
    mocks.payables = mocks.payables.map((payable) => ({ ...payable, status: "paid" }));
    mocks.existingBatch = { id: BATCH };

    expect(await call(form())).toEqual({ success: "Pago registrado: 2 facturas por 750.50 DOP" });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("en dólares envía la tasa en todas las líneas", async () => {
    mocks.payables = mocks.payables.map((payable) => ({ ...payable, currency: "USD" }));
    const result = await call(form({ exchange_rate: "58.5" }));
    expect(result.success).toContain("USD");
    expect(mocks.rpc.mock.calls[0]![1].p_lines.map((line: { exchange_rate: number }) => line.exchange_rate)).toEqual([58.5, 58.5]);
  });

  it("en dólares sin tasa no llama al RPC", async () => {
    mocks.payables = mocks.payables.map((payable) => ({ ...payable, currency: "USD" }));
    const result = await call(form({ exchange_rate: "" }));
    expect(result.error).toMatch(/tasa de cambio/);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("no llama al RPC si el formulario es inválido", async () => {
    const result = await call(form({}, []));
    expect(result.error).toBe("Selecciona al menos una factura");
    expect(result.notWritten).toBe(true);
    expect((await call(form({ bank_account_id: "" }))).error).toMatch(/cuenta bancaria/);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza facturas faltantes y deja al RPC resolver el estado", async () => {
    mocks.payables = [{ id: P1, status: "open", currency: "DOP", supplier_id: SUPPLIER }];
    expect((await call(form())).error).toMatch(/ya no está disponible/);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.payables = [
      { id: P1, status: "open", currency: "DOP", supplier_id: SUPPLIER },
      { id: P2, status: "paid", currency: "DOP", supplier_id: SUPPLIER }
    ];
    mocks.rpc.mockResolvedValue({ error: { message: "Payable is not open" } });
    expect((await call(form())).error).toBe("La cuenta por pagar no está disponible");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    mocks.payablesError = { message: "boom" };
    expect((await call(form())).error).toMatch(/ya no está disponible/);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("rechaza proveedores o monedas mezcladas", async () => {
    mocks.payables = [
      { id: P1, status: "open", currency: "DOP", supplier_id: SUPPLIER },
      { id: P2, status: "open", currency: "DOP", supplier_id: "88888888-8888-4888-8888-888888888888" }
    ];
    expect((await call(form())).error).toBe("Todas las facturas de un pago deben ser del mismo proveedor");
    mocks.payables = [
      { id: P1, status: "open", currency: "DOP", supplier_id: SUPPLIER },
      { id: P2, status: "open", currency: "USD", supplier_id: SUPPLIER }
    ];
    expect((await call(form())).error).toBe("Todas las facturas de un pago deben estar en la misma moneda");
    mocks.payables = [
      { id: P1, status: "open", currency: "DOP", supplier_id: null },
      { id: P2, status: "open", currency: "DOP", supplier_id: null }
    ];
    expect((await call(form())).error).toBe("Todas las facturas de un pago deben ser del mismo proveedor");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("traduce el error de la base y no audita ni revalida", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "The cash box does not have enough balance for this payment" } });
    const result = await call(form());
    expect(result).toEqual({ error: "La caja no tiene saldo suficiente para este pago" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("getSupplierBatchAttemptStatusAction", () => {
  it("restaura la clave al formulario real y confirma lote aplicado sin reenviarlo", async () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    };
    const key = supplierBatchAttemptStorageKey("d1", "u1");
    storage.setItem(key, JSON.stringify({ batchId: BATCH, payloadHash: "a".repeat(64) }));
    const restored = loadSupplierBatchAttempt(storage, key, "99999999-9999-4999-8999-999999999999");
    mocks.lookupBatch = { id: BATCH, record_status: "active" };

    const html = renderToStaticMarkup(createElement(RecordSupplierBatchPayment, {
      batchId: restored.batchId,
      dealerId: "d1",
      actorId: "u1",
      payables: [],
      cashBoxes: [],
      bankAccounts: [],
      today: "2026-12-07"
    }));
    const statusData = new FormData();
    statusData.set("batch_id", restored.batchId);

    expect(html).toContain(`name="batch_id" value="${BATCH}"`);
    expect(await callBatchStatus(statusData)).toEqual({ success: "registered:active" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("confirma pagos activos y anulados solo con dealer y actor actuales", async () => {
    const data = new FormData();
    data.set("batch_id", BATCH);
    mocks.lookupBatch = { id: BATCH, record_status: "active" };

    expect(await callBatchStatus(data)).toEqual({ success: "registered:active" });
    expect(mocks.batchScopes).toEqual([
      { column: "dealer_id", value: "d1" },
      { column: "created_by", value: "u1" },
      { column: "id", value: BATCH }
    ]);

    mocks.batchScopes = [];
    mocks.lookupBatch = { id: BATCH, record_status: "voided" };
    expect(await callBatchStatus(data)).toEqual({ success: "registered:voided" });
  });

  it("mantiene ambiguo el intento cuando no encuentra un lote", async () => {
    const data = new FormData();
    data.set("batch_id", BATCH);
    expect(await callBatchStatus(data)).toEqual({ success: "pending" });
  });
});

describe("voidSupplierBatchAction", () => {
  const voidForm = (overrides: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ batch_id: BATCH, reason: "Pago registrado por error", ...overrides })) data.set(key, value);
    return data;
  };

  it("anula el lote completo con un solo RPC", async () => {
    const result = await callVoid(voidForm());
    expect(result.success).toMatch(/Pago anulado/);
    expect(mocks.rpc).toHaveBeenCalledWith("void_supplier_payment_batch", {
      p_dealer_id: "d1",
      p_actor_id: "u1",
      p_batch_id: BATCH,
      p_reason: "Pago registrado por error"
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "status_change", entity: "supplier_payment_batch", entityId: BATCH }));
  });

  it("valida el id y el motivo antes de llamar a la base", async () => {
    expect((await callVoid(voidForm({ batch_id: "x" }))).error).toBe("Pago no encontrado");
    expect((await callVoid(voidForm({ reason: "ok" }))).error).toBe("Indica un motivo de al menos cinco caracteres");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("traduce el error cuando el lote ya estaba anulado", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "Payment batch is not active for this dealer" } });
    expect(await callVoid(voidForm())).toEqual({ error: "El pago ya estaba anulado o no existe" });
  });
});
