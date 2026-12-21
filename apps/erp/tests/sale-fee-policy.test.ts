import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  revalidatePath: vi.fn(),
  vehicle: null as unknown,
  activePolicy: null as unknown,
  purchaseItems: [] as unknown[],
  purchaseOrder: null as unknown,
  supportDocuments: [] as unknown[],
  supplierDocuments: [] as unknown[]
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
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/ecf-transmission", () => ({ transmitEcfInvoice: vi.fn() }));
vi.mock("@/lib/document-verification", () => ({ verifyCustomerDocuments: vi.fn() }));
vi.mock("@/lib/fiscal-document", () => ({ missingIssuerFields: vi.fn() }));
vi.mock("@/lib/document-validation", () => ({ validateDocument: vi.fn() }));
vi.mock("@/lib/fiscal-accounting-validation", () => ({ validateFiscalInvoice: vi.fn() }));
vi.mock("@/lib/ecf-lifecycle", () => ({ evaluateTraditionalNcfEmission: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

import { createSaleOrderAction } from "@/app/(dashboard)/sales/actions";
import { salePriceFromListPrice } from "@/lib/lead-quote-handoff";

describe("sale fee policy at order creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.serverFrom.mockImplementation(() => makeQuery({ count: 0, data: null, error: null }));
    mocks.vehicle = {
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
        list_currency: "DOP",
        updated_at: "2026-11-13T14:00:00Z",
        purchase_price: null,
        purchase_currency: null
    };
    mocks.activePolicy = null;
    mocks.purchaseItems = [];
    mocks.purchaseOrder = null;
    mocks.supportDocuments = [];
    mocks.supplierDocuments = [];
    mocks.adminFrom.mockImplementation((table: string) => makeQuery({
      data: table === "vehicles" ? mocks.vehicle
        : table === "dealer_sale_fee_policy_versions" ? mocks.activePolicy
          : table === "purchase_order_items" ? mocks.purchaseItems
            : table === "purchase_orders" ? mocks.purchaseOrder
              : table === "purchase_order_support_documents" ? mocks.supportDocuments
                : table === "supplier_tax_documents" ? mocks.supplierDocuments
                  : null,
      error: null
    }));
    mocks.rpc.mockResolvedValue({ data: "f7333333-3333-4333-8333-333333333334", error: null });
  });

  it("recalcula las tasas en el servidor y las cobra como líneas exentas para importados", async () => {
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
        sale_price: 1073150,
        subtotal: 1016299.15,
        itbis: 163700.85,
        placa_amount: 102850,
        marbete_amount: 4000,
        co2_amount: 0,
        total: 1180000
      }),
      p_fees: [
        expect.objectContaining({ concept: "placa", amount: 102850, mode: "additional" }),
        expect.objectContaining({ concept: "marbete", amount: 4000, mode: "additional" })
      ]
    }));
  });

  it("crear la orden refresca el detalle del vehículo y la lista de inventario", async () => {
    const formData = new FormData();
    for (const [key, value] of Object.entries({
      customer_id: "f7333333-3333-4333-8333-333333333332",
      vehicle_id: "f7333333-3333-4333-8333-333333333333",
      sale_price: "1180000",
      sale_currency: "DOP",
      tasa_cambio: "60.5",
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12"
    })) formData.set(key, value);

    await expect(createSaleOrderAction({}, formData)).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory/f7333333-3333-4333-8333-333333333333");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });

  it("ignora los modos de cargo enviados por el cliente y cobra las tasas DGII del importado", async () => {
    const formData = new FormData();
    for (const [key, value] of Object.entries({
      customer_id: "f7333333-3333-4333-8333-333333333332",
      vehicle_id: "f7333333-3333-4333-8333-333333333333",
      sale_price: "1180000",
      sale_currency: "DOP",
      tasa_cambio: "60.5",
      fee_mode_placa: "informational",
      fee_mode_marbete: "included",
      fee_mode_co2: "additional",
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      due_date: "2026-12-10"
    })) formData.set(key, value);

    await expect(createSaleOrderAction({}, formData)).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });

    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        sale_price: 1073150,
        placa_amount: 102850,
        marbete_amount: 4000,
        co2_amount: 0,
        total: 1180000
      }),
      p_fees: [
        expect.objectContaining({ concept: "placa", amount: 102850, mode: "additional" }),
        expect.objectContaining({ concept: "marbete", amount: 4000, mode: "additional" })
      ]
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

  function enablePolicy(source: string, classification: string | null | undefined) {
    mocks.activePolicy = {
      id: "f7333333-3333-4333-8333-333333333335",
      version: 2,
      status: "active",
      rules: {
        schema_version: 2,
        origin_rules: classification === undefined ? {} : { [source]: classification },
        rules: { additional: { currently_blocked: true } }
      }
    };
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), source };
  }

  function dealerPurchaseFixture() {
    enablePolicy("dealer_purchase", "dealer_purchase");
    mocks.vehicle = {
      ...(mocks.vehicle as Record<string, unknown>),
      status: "in_stock",
      source: "dealer_purchase",
      cif_usd: null,
      placa_amount: 0.01,
      marbete_amount: 0.18,
      co2_amount: 0,
      purchase_price: 0.19,
      purchase_currency: "DOP"
    };
    mocks.purchaseItems = [{
      amount: 0.01,
      itbis: 0.18,
      currency: "DOP",
      purchase_order_id: "f7333333-3333-4333-8333-333333333336"
    }];
    mocks.purchaseOrder = {
      id: "f7333333-3333-4333-8333-333333333336",
      currency: "DOP",
      dealer_invoice_no: "F-PO-1"
    };
    mocks.supportDocuments = [{
      id: "f7333333-3333-4333-8333-333333333337",
      status: "active",
      source_file_path: "f7333333-3333-4333-8333-333333333331/purchases/support.pdf"
    }];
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

  it("no agrega cargos automáticos a orígenes locales sin política activa", async () => {
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), source: "trade_in" };

    const action = createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1180000",
      sale_price: "1"
    }));

    await expect(action).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        sale_price: 1180000,
        placa_amount: 0,
        marbete_amount: 0,
        co2_amount: 0,
        total: 1180000
      }),
      p_fees: []
    }));
  });

  it("forces imported modes and recalculates from the submitted list price, ignoring fee-mode tampering", async () => {
    enablePolicy("purchase", "imported");
    const action = createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1180000",
      sale_price: "7",
      fee_mode_placa: "additional",
      fee_mode_marbete: "included",
      fee_mode_co2: "additional"
    }));

    await expect(action).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        fee_policy_id: "f7333333-3333-4333-8333-333333333335",
        expected_vehicle_updated_at: "2026-11-13T14:00:00Z",
        sale_price: 1073150,
        subtotal: 1016299.15,
        itbis: 163700.85,
        total: 1180000,
        placa_amount: 102850,
        marbete_amount: 4000,
        co2_amount: 0
      }),
      p_fees: [
        expect.objectContaining({ concept: "placa", amount: 102850, mode: "additional", policy_version: "f7333333-3333-4333-8333-333333333335" }),
        expect.objectContaining({ concept: "marbete", amount: 4000, mode: "additional", policy_version: "f7333333-3333-4333-8333-333333333335" })
      ]
    }));
  });

  it("creates no fee lines for local vehicles and uses the list price, not the hidden sale price", async () => {
    enablePolicy("trade_in", "local");
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), source: "trade_in" };

    const action = createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "850000",
      sale_price: "1",
      fee_mode_placa: "additional"
    }));

    await expect(action).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        fee_policy_id: "f7333333-3333-4333-8333-333333333335",
        sale_price: 850000,
        placa_amount: 0,
        marbete_amount: 0,
        co2_amount: 0,
        total: 850000
      }),
      p_fees: []
    }));
  });

  it("uses the accepted CRM quote and policy-resolved class for the same server and preview price", async () => {
    const leadId = "f7333333-3333-4333-8333-333333333338";
    const quoteId = "f7333333-3333-4333-8333-333333333339";
    const vehicleId = "f7333333-3333-4333-8333-333333333333";
    const dealerId = "f7333333-3333-4333-8333-333333333331";
    const agreedPrice = 850000;
    enablePolicy("trade_in", "local");
    mocks.vehicle = {
      ...(mocks.vehicle as Record<string, unknown>),
      source: "trade_in",
      list_price: agreedPrice,
      list_currency: "DOP"
    };
    mocks.serverFrom.mockImplementation((table: string) => makeQuery({
      data: table === "leads"
        ? { id: leadId, dealer_id: dealerId, archived_at: null }
        : table === "lead_vehicle_quotes"
          ? {
            id: quoteId,
            dealer_id: dealerId,
            lead_id: leadId,
            vehicle_id: vehicleId,
            price: agreedPrice,
            currency: "DOP",
            valid_until: "2030-01-01",
            status: "accepted"
          }
          : null,
      count: 0,
      error: null
    }));

    const action = createSaleOrderAction({}, baseForm({
      lead_id: leadId,
      quote_id: quoteId,
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: String(agreedPrice),
      sale_price: "1"
    }));
    await expect(action).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });

    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_from_lead_with_quote_and_fees", expect.any(Object));
    const [, rpcArgs] = mocks.rpc.mock.calls[0] as [string, { p_order: Record<string, unknown>; p_fees: unknown[] }];
    const previewPrice = salePriceFromListPrice(agreedPrice, "trade_in", 25000, "local");
    expect(rpcArgs.p_order).toMatchObject({ sale_price: previewPrice, total: previewPrice });
    expect(rpcArgs.p_fees).toEqual([]);
  });

  it("includes dealer-purchase charges without adding them again to the order total", async () => {
    dealerPurchaseFixture();

    const action = createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1000",
      sale_price: "1"
    }));

    await expect(action).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
      p_order: expect.objectContaining({
        fee_policy_id: "f7333333-3333-4333-8333-333333333335",
        sale_price: 1000,
        total: 1000
      }),
      p_fees: expect.arrayContaining([
        expect.objectContaining({ concept: "placa", amount: 0.01, mode: "included", policy_version: "f7333333-3333-4333-8333-333333333335" }),
        expect.objectContaining({ concept: "marbete", amount: 0.18, mode: "included", policy_version: "f7333333-3333-4333-8333-333333333335" })
      ])
    }));
  });

  it.each([
    ["a one-cent purchase-price mismatch", { purchase_price: 0.2 }],
    ["a currency mismatch", { purchase_currency: "USD" }]
  ])("rejects dealer purchase evidence with %s", async (_case, vehicleOverride) => {
    dealerPurchaseFixture();
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), ...vehicleOverride };

    const result = await createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1000"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects a dealer purchase without a positive agreed acquisition price", async () => {
    dealerPurchaseFixture();
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), purchase_price: 0 };

    const result = await createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1000"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["no purchase-order item", []],
    ["multiple purchase-order items", [
      { amount: 0.01, itbis: 0.18, currency: "DOP", purchase_order_id: "f7333333-3333-4333-8333-333333333336" },
      { amount: 0.01, itbis: 0.18, currency: "DOP", purchase_order_id: "f7333333-3333-4333-8333-333333333336" }
    ]]
  ])("rejects dealer purchase with %s", async (_case, items) => {
    dealerPurchaseFixture();
    mocks.purchaseItems = items;

    const result = await createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1000"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects a dealer purchase with no active purchase support", async () => {
    dealerPurchaseFixture();
    mocks.supportDocuments = [{ status: "voided", source_file_path: "old.pdf" }];

    const result = await createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1000"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  describe("tasa de cambio: fecha y fuente", () => {
    const usdForm = (overrides: Record<string, string> = {}) => baseForm({
      sale_currency: "USD",
      sale_price: "20000",
      tasa_cambio: "60.5",
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      ...overrides
    });

    it("exige la fuente de la tasa en ventas en USD", async () => {
      const result = await createSaleOrderAction({}, usdForm({ tasa_cambio_fecha: "2020-01-15" }));
      expect(result).toEqual({ error: "Indica la fuente de la tasa de cambio: Banco Central, tasa del vehículo o manual." });
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("exige la fecha de la tasa en ventas en USD", async () => {
      const result = await createSaleOrderAction({}, usdForm({ tasa_cambio_fuente: "manual" }));
      expect(result).toEqual({ error: "Indica la fecha a la que corresponde la tasa de cambio." });
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("rechaza una fuente desconocida y una fecha futura", async () => {
      const unknownSource = await createSaleOrderAction({}, usdForm({ tasa_cambio_fecha: "2020-01-15", tasa_cambio_fuente: "inventada" }));
      expect(unknownSource).toMatchObject({ error: expect.any(String) });
      const future = await createSaleOrderAction({}, usdForm({ tasa_cambio_fecha: "2099-01-01", tasa_cambio_fuente: "manual" }));
      expect(future).toEqual({ error: "La fecha de la tasa de cambio no puede ser futura." });
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("guarda tasa, fecha y fuente en la orden de una venta en USD", async () => {
      await expect(createSaleOrderAction({}, usdForm({ tasa_cambio_fecha: "2020-01-15", tasa_cambio_fuente: "banco_central" })))
        .rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
      expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
        p_order: expect.objectContaining({
          sale_currency: "USD",
          exchange_rate: 60.5,
          exchange_rate_date: "2020-01-15",
          exchange_rate_source: "banco_central"
        })
      }));
    });

    it("no guarda fecha ni fuente en una venta en DOP, aunque conserve la tasa del CIF", async () => {
      await expect(createSaleOrderAction({}, baseForm({
        sale_type: "financed",
        down_payment: "0",
        dealer_financed_amount: "0",
        term_months: "12",
        tasa_cambio: "60.5",
        tasa_cambio_fecha: "2020-01-15",
        tasa_cambio_fuente: "manual"
      }))).rejects.toMatchObject({ digest: "NEXT_REDIRECT" });
      expect(mocks.rpc).toHaveBeenCalledWith("create_sale_order_with_initial_payment_and_fees", expect.objectContaining({
        p_order: expect.objectContaining({ sale_currency: "DOP", exchange_rate: 60.5, exchange_rate_date: null, exchange_rate_source: null })
      }));
    });
  });

  it.each([
    ["unmapped", "trade_in", null, "available"],
    ["excluded", "consignment", "excluded", "consigned"],
    ["unknown", "unrecognized", undefined, "available"]
  ])("blocks a %s origin under the active policy", async (_case, source, classification, status) => {
    enablePolicy(source, classification);
    mocks.vehicle = { ...(mocks.vehicle as Record<string, unknown>), status };

    const result = await createSaleOrderAction({}, baseForm({
      sale_type: "financed",
      down_payment: "0",
      dealer_financed_amount: "0",
      term_months: "12",
      list_price: "1180000"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
