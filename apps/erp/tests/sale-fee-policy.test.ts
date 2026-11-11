import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverFrom: vi.fn(),
  adminFrom: vi.fn()
}));

type QueryResult = { data?: unknown; count?: number; error?: null };
type Query = PromiseLike<QueryResult> & {
  select: (...args: unknown[]) => Query;
  eq: (...args: unknown[]) => Query;
  maybeSingle: () => Promise<QueryResult>;
};

function makeQuery(result: QueryResult): Query {
  const query: Query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => result,
    then: (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected)
  };
  return query;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
  decryptPii: vi.fn(),
  encryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: vi.fn() }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "f7333333-3333-4333-8333-333333333331", "f7333333-3333-4333-8333-333333333332")
}));
vi.mock("next/navigation", () => ({
  redirect: () => { throw Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT" }); }
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ecf-transmission", () => ({ transmitEcfInvoice: vi.fn() }));
vi.mock("@/lib/document-verification", () => ({ verifyCustomerDocuments: vi.fn() }));
vi.mock("@/lib/fiscal-document", () => ({ missingIssuerFields: vi.fn() }));
vi.mock("@/lib/document-validation", () => ({ validateDocument: vi.fn() }));
vi.mock("@/lib/fiscal-accounting-validation", () => ({ validateFiscalInvoice: vi.fn() }));
vi.mock("@/lib/ecf-lifecycle", () => ({ evaluateTraditionalNcfEmission: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

import { createSaleOrderAction } from "@/app/(dashboard)/sales/actions";

describe("sale fee policy at order creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.serverFrom.mockImplementation(() => makeQuery({ count: 0, data: null, error: null }));
    mocks.adminFrom.mockImplementation((table: string) => makeQuery({
      data: table === "vehicles" ? {
        id: "f7333333-3333-4333-8333-333333333333",
        dealer_id: "f7333333-3333-4333-8333-333333333331",
        status: "available",
        source: "purchase",
        cif_usd: 10000,
        cif_exchange_rate: 60.5,
        co2_g_km: 100,
        year: 2025,
        placa_amount: null,
        placa_currency: "DOP",
        marbete_amount: null,
        co2_amount: null,
        co2_currency: "DOP",
        list_price: 1180000,
        list_currency: "DOP"
      } : null,
      error: null
    }));
    mocks.rpc.mockResolvedValue({ data: "f7333333-3333-4333-8333-333333333334", error: null });
  });

  it("recalcula tasas derivadas en el servidor y deja los cargos informativos por defecto", async () => {
    const formData = new FormData();
    for (const [key, value] of Object.entries({
      customer_id: "f7333333-3333-4333-8333-333333333332",
      vehicle_id: "f7333333-3333-4333-8333-333333333333",
      sale_price: "1180000",
      sale_currency: "DOP",
      tasa_cambio: "60.5",
      placa_amount: "1",
      marbete_amount: "2",
      co2_amount: "3",
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      due_date: "2026-12-10"
    })) formData.set(key, value);

    await expect(createSaleOrderAction({}, formData)).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });

    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        placa_amount: 0,
        marbete_amount: 0,
        co2_amount: 0,
        total: 1180000
      }),
      p_fees: expect.arrayContaining([
        expect.objectContaining({ concept: "placa", amount: 102850, mode: "informational" }),
        expect.objectContaining({ concept: "marbete", amount: 3000, mode: "informational" })
      ])
    }));
  });

  it("persiste un cargo informativo y lo excluye del total cobrable", async () => {
    const formData = new FormData();
    for (const [key, value] of Object.entries({
      customer_id: "f7333333-3333-4333-8333-333333333332",
      vehicle_id: "f7333333-3333-4333-8333-333333333333",
      sale_price: "1180000",
      sale_currency: "DOP",
      tasa_cambio: "60.5",
      fee_mode_placa: "informational",
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      due_date: "2026-12-10"
    })) formData.set(key, value);

    await expect(createSaleOrderAction({}, formData)).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });

    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        placa_amount: 0,
        marbete_amount: 0,
        total: 1180000
      }),
      p_fees: expect.arrayContaining([
        expect.objectContaining({ concept: "placa", amount: 102850, mode: "informational" }),
        expect.objectContaining({ concept: "marbete", amount: 3000, mode: "informational" })
      ])
    }));
  });

  function baseForm(overrides: Record<string, string>) {
    const formData = new FormData();
    for (const [key, value] of Object.entries({
      customer_id: "f7333333-3333-4333-8333-333333333332",
      vehicle_id: "f7333333-3333-4333-8333-333333333333",
      sale_price: "1180000",
      sale_currency: "DOP",
      sale_type: "cash"
    })) formData.set(key, value);
    for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
    return formData;
  }

  it("rechaza una moneda de venta no permitida", async () => {
    const result = await createSaleOrderAction({}, baseForm({ sale_currency: "EUR" }));
    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("exige tasa de cambio cuando el vehículo la requiere", async () => {
    mocks.adminFrom.mockImplementation((table: string) => makeQuery({
      data: table === "vehicles" ? {
        id: "f7333333-3333-4333-8333-333333333333",
        dealer_id: "f7333333-3333-4333-8333-333333333331",
        status: "available",
        source: "purchase",
        cif_usd: 10000,
        cif_exchange_rate: null,
        co2_g_km: 100,
        year: 2025,
        placa_amount: null,
        placa_currency: "DOP",
        marbete_amount: null,
        co2_amount: null,
        co2_currency: "DOP",
        list_price: 1180000,
        list_currency: "DOP"
      } : null,
      error: null
    }));

    const result = await createSaleOrderAction({}, baseForm({ sale_type: "financed", down_payment: "0", term_months: "12" }));
    expect(result).toEqual({ error: "Tasa de cambio requerida para esta venta" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("exige fuente de cobro cuando hay cuota inicial", async () => {
    const result = await createSaleOrderAction({}, baseForm({ sale_type: "financed", down_payment: "50000", dealer_financed_amount: "0", term_months: "12" }));
    expect(result).toEqual({ error: "Selecciona cómo se cobrará la cuota inicial." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza cargos adicionales hasta que exista autorización de Finanzas", async () => {
    const result = await createSaleOrderAction({}, baseForm({ fee_mode_placa: "additional" }));

    expect(result).toEqual({ error: "Los cargos adicionales requieren autorización de Finanzas." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requiere soporte y precio pactado antes de marcar cargos como incluidos", async () => {
    const result = await createSaleOrderAction({}, baseForm({ fee_mode_placa: "included" }));

    expect(result).toEqual({ error: "Los cargos incluidos requieren soporte de compra y precio pactado." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
