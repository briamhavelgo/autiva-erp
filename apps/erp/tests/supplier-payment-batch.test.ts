import { describe, expect, it } from "vitest";
import { batchPaymentId } from "@/lib/supplier-payment-batch-ids";
import { batchTotals, buildBatchRpcLines, groupSupplierPayments, MAX_BATCH_LINES, parseSupplierPaymentBatch, prepareSupplierPaymentHistory, supplierBatchDocumentIds, supplierPaymentHistoryIsPartial, type SupplierPaymentView } from "@/lib/supplier-payment-batch";
import { supplierPaymentErrorMessage } from "@/lib/supplier-payment";

const BATCH = "11111111-1111-4111-8111-111111111111";
const P1 = "22222222-2222-4222-8222-222222222221";
const P2 = "22222222-2222-4222-8222-222222222222";
const BANK = "33333333-3333-4333-8333-333333333333";
const CASH = "44444444-4444-4444-8444-444444444444";
const DOC = "55555555-5555-4555-8555-555555555555";

function raw(overrides: Record<string, string> = {}, lines?: unknown): Record<string, string> {
  return {
    batch_id: BATCH,
    paid_at: "2026-12-04",
    payment_form: "2",
    transfer_kind: "transfer",
    bank_account_id: BANK,
    exchange_rate: "1",
    reference: "TRF-1",
    lines: JSON.stringify(lines ?? [{ payable_id: P1, amount: 500 }, { payable_id: P2, amount: 250.5 }]),
    ...overrides
  };
}

describe("parseSupplierPaymentBatch", () => {
  it("lee un lote por transferencia con dos facturas", () => {
    const result = parseSupplierPaymentBatch(raw());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ batchId: BATCH, method: "transfer", bankAccountId: BANK, cashBoxId: null, reference: "TRF-1", paymentForm: 2 });
    expect(result.data.lines).toHaveLength(2);
    expect(result.data.lines[1]).toMatchObject({ payableId: P2, amount: 250.5, documentId: null, itbisRetained: 0, isrRetained: 0 });
  });

  it("un cheque usa el método cheque y el efectivo exige una caja", () => {
    const check = parseSupplierPaymentBatch(raw({ transfer_kind: "check" }));
    expect(check.ok && check.data.method).toBe("check");
    const cashWithoutBox = parseSupplierPaymentBatch(raw({ payment_form: "1", bank_account_id: "" }));
    expect(cashWithoutBox).toEqual({ ok: false, error: "Selecciona la caja de donde sale el efectivo" });
    const cash = parseSupplierPaymentBatch(raw({ payment_form: "1", bank_account_id: "", cash_box_id: CASH }));
    expect(cash.ok && cash.data).toMatchObject({ method: "cash", cashBoxId: CASH, bankAccountId: null });
  });

  it("exige cuenta bancaria para transferencia y tarjeta", () => {
    expect(parseSupplierPaymentBatch(raw({ bank_account_id: "" }))).toEqual({ ok: false, error: "Selecciona la cuenta bancaria de donde sale el pago" });
    expect(parseSupplierPaymentBatch(raw({ payment_form: "3", bank_account_id: "" }))).toEqual({ ok: false, error: "Selecciona la cuenta bancaria de la tarjeta" });
  });

  it("solo acepta formas de pago que mueven dinero de una cuenta o caja", () => {
    for (const form of ["0", "4", "5", "6", "7"]) {
      expect(parseSupplierPaymentBatch(raw({ payment_form: form })).ok).toBe(false);
    }
  });

  it("rechaza lotes vacíos, repetidos o demasiado grandes", () => {
    expect(parseSupplierPaymentBatch(raw({}, []))).toEqual({ ok: false, error: "Selecciona al menos una factura" });
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 10 }, { payable_id: P1, amount: 20 }]))).toEqual({
      ok: false,
      error: "Una factura no puede repetirse dentro del mismo pago"
    });
    const many = Array.from({ length: MAX_BATCH_LINES + 1 }, (_, index) => ({
      payable_id: `22222222-2222-4222-8222-${String(index).padStart(12, "0")}`,
      amount: 1
    }));
    expect(parseSupplierPaymentBatch(raw({}, many)).ok).toBe(false);
    expect(parseSupplierPaymentBatch(raw({ lines: "no es json" }))).toEqual({ ok: false, error: "Las facturas del pago no son válidas" });
    expect(parseSupplierPaymentBatch(raw({ lines: "{}" }))).toEqual({ ok: false, error: "Las facturas del pago no son válidas" });
  });

  it("valida montos, decimales y fecha", () => {
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 0 }])).ok).toBe(false);
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: -5 }])).ok).toBe(false);
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: "abc" }])).ok).toBe(false);
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 10.005 }]))).toEqual({ ok: false, error: "Los montos llevan máximo dos decimales" });
    expect(parseSupplierPaymentBatch(raw({ paid_at: "2026-02-30" }))).toEqual({ ok: false, error: "La fecha de pago no es válida" });
    expect(parseSupplierPaymentBatch(raw({ batch_id: "no-uuid" })).ok).toBe(false);
    expect(parseSupplierPaymentBatch(raw({ reference: "x".repeat(81) })).ok).toBe(false);
  });

  it("las retenciones exigen factura 606 y tipo de ISR", () => {
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 100, itbis_retained: 10 }]))).toEqual({
      ok: false,
      error: "Vincula una factura 606 para registrar retenciones"
    });
    expect(parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 100, document_id: DOC, isr_retained: 5 }]))).toEqual({
      ok: false,
      error: "Selecciona el tipo de retención de ISR"
    });
    const ok = parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 100, document_id: DOC, itbis_retained: "18", isr_retention_type: "1", isr_retained: "2" }]));
    expect(ok.ok && ok.data.lines[0]).toMatchObject({ documentId: DOC, itbisRetained: 18, isrRetentionType: 1, isrRetained: 2 });
  });

  it("trata «__none» como sin factura 606", () => {
    const result = parseSupplierPaymentBatch(raw({}, [{ payable_id: P1, amount: 100, document_id: "__none" }]));
    expect(result.ok && result.data.lines[0]?.documentId).toBeNull();
  });
});

describe("buildBatchRpcLines", () => {
  const input = (() => {
    const parsed = parseSupplierPaymentBatch(raw({ exchange_rate: "58.5" }, [
      { payable_id: P1, amount: 100, document_id: DOC, itbis_retained: 18, isr_retention_type: 1, isr_retained: 2 },
      { payable_id: P2, amount: 50 }
    ]));
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.data;
  })();
  const idFor = (payableId: string) => `pay-${payableId}`;

  it("en pesos: la factura 606 usa tasa 1 y el pago sin factura no lleva tasa", () => {
    const built = buildBatchRpcLines(input, "DOP", idFor);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.lines[0]).toEqual({
      payment_id: `pay-${P1}`, payable_id: P1, amount: 100, document_id: DOC, payment_form: 2,
      exchange_rate: 1, itbis_retained: 18, isr_retention_type: 1, isr_retained: 2
    });
    expect(built.lines[1]).toMatchObject({ document_id: null, payment_form: null, exchange_rate: null, isr_retention_type: null });
  });

  it("en dólares: todas las líneas llevan la tasa del lote", () => {
    const built = buildBatchRpcLines(input, "USD", idFor);
    expect(built.ok && built.lines.map((line) => line.exchange_rate)).toEqual([58.5, 58.5]);
  });

  it("en dólares sin tasa se rechaza", () => {
    const parsed = parseSupplierPaymentBatch(raw({ exchange_rate: "" }));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(buildBatchRpcLines(parsed.data, "USD", idFor)).toEqual({ ok: false, error: "Indica la tasa de cambio del pago en dólares: el asiento la usa" });
  });
});

describe("batchTotals", () => {
  it("suma en centavos sin arrastrar errores de coma flotante", () => {
    const totals = batchTotals([
      { amount: 0.1, itbisRetained: 0, isrRetained: 0 },
      { amount: 0.2, itbisRetained: 0.07, isrRetained: 0.01 }
    ]);
    expect(totals).toEqual({ paid: 0.3, retained: 0.08, settled: 0.38, count: 2 });
  });

  it("un lote vacío suma cero", () => {
    expect(batchTotals([])).toEqual({ paid: 0, retained: 0, settled: 0, count: 0 });
  });
});

describe("batchPaymentId", () => {
  it("es estable para el mismo lote y la misma factura, y distinto entre facturas y lotes", () => {
    expect(batchPaymentId(BATCH, P1)).toBe(batchPaymentId(BATCH, P1));
    expect(batchPaymentId(BATCH, P1)).not.toBe(batchPaymentId(BATCH, P2));
    expect(batchPaymentId(BATCH, P1)).not.toBe(batchPaymentId("66666666-6666-4666-8666-666666666666", P1));
  });

  it("devuelve un UUID versión 4 válido", () => {
    expect(batchPaymentId(BATCH, P1)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("supplierPaymentErrorMessage (lotes)", () => {
  it("traduce los errores del lote", () => {
    expect(supplierPaymentErrorMessage({ message: "All payables of a batch must belong to the same supplier" })).toBe("Todas las facturas de un pago deben ser del mismo proveedor");
    expect(supplierPaymentErrorMessage({ message: "All payables of a batch must share the same currency" })).toBe("Todas las facturas de un pago deben estar en la misma moneda");
    expect(supplierPaymentErrorMessage({ message: "This payment belongs to a payment batch; void the whole batch" })).toMatch(/anula el lote completo/);
    expect(supplierPaymentErrorMessage({ message: "Payment batch is not active for this dealer" })).toBe("El pago ya estaba anulado o no existe");
    expect(supplierPaymentErrorMessage({ message: "The cash box does not have enough balance for this payment" })).toBe("La caja no tiene saldo suficiente para este pago");
  });
});

describe("groupSupplierPayments", () => {
  const pay = (overrides: Partial<SupplierPaymentView> & Pick<SupplierPaymentView, "id">): SupplierPaymentView => ({
    payableId: `payable-${overrides.id}`,
    payableLabel: "Factura",
    date: "2026-12-01",
    amount: 100,
    currency: "DOP",
    method: "transfer",
    reference: null,
    batchId: null,
    ...overrides
  });

  it("agrupa lotes y pagos sueltos con suma y detalle ordenado", () => {
    const result = groupSupplierPayments([
      pay({ id: "a", batchId: "L1", amount: 500.1, payableLabel: "Zeta", reference: "CHQ-1", date: "2026-12-03" }),
      pay({ id: "b", batchId: "L1", amount: 250.2, payableLabel: "Alfa", reference: "CHQ-1", date: "2026-12-03" }),
      pay({ id: "c", amount: 75 }),
      pay({ id: "d", batchId: "L2", amount: 40, date: "2026-12-05" })
    ]);

    expect(result.batches.map((batch) => [batch.id, batch.total, batch.payments.length])).toEqual([["L2", 40, 1], ["L1", 750.3, 2]]);
    expect(result.batches[1]?.payments.map((payment) => payment.payableLabel)).toEqual(["Alfa", "Zeta"]);
    expect(result.batches[1]).toMatchObject({ date: "2026-12-03", method: "transfer", reference: "CHQ-1", currency: "DOP" });
    expect(result.singles.map((payment) => payment.id)).toEqual(["c"]);
  });

  it("ordena pagos recientes primero y retorna historial vacío", () => {
    const result = groupSupplierPayments([pay({ id: "old", date: "2026-11-01" }), pay({ id: "new", date: "2026-12-09" })]);
    expect(result.singles.map((payment) => payment.id)).toEqual(["new", "old"]);
    expect(groupSupplierPayments([])).toMatchObject({ batches: [], singles: [], history: [] });
  });

  it("no calcula total de lote a partir de historial parcial", () => {
    const result = groupSupplierPayments([pay({ id: "partial", batchId: "L1", amount: 75 })], true);
    expect(result.batches[0]).toMatchObject({ total: null, payments: [{ id: "partial" }] });
  });

  it("mezcla cronológicamente lotes y pagos sueltos con desempate estable", () => {
    const result = groupSupplierPayments([
      pay({ id: "z-batch", batchId: "L1", date: "2026-12-03" }),
      pay({ id: "b-single", date: "2026-12-05" }),
      pay({ id: "a-batch", batchId: "L2", date: "2026-12-05" }),
      pay({ id: "old-single", date: "2026-12-01" })
    ]);
    expect(result.history.map((entry) => entry.type === "batch" ? entry.batch.id : entry.payment.id)).toEqual([
      "b-single", "L2", "L1", "old-single"
    ]);
  });

  it("detecta truncamiento con conteos exactos sin confundir el límite exacto", () => {
    expect(supplierPaymentHistoryIsPartial(200, 200, 500, 500)).toBe(false);
    expect(supplierPaymentHistoryIsPartial(201, 200, 500, 500)).toBe(true);
    expect(supplierPaymentHistoryIsPartial(200, 200, 501, 500)).toBe(true);
    expect(supplierPaymentHistoryIsPartial(null, 200, 500, 500)).toBe(true);
  });

  it("pide documentos fiscales vinculados aunque sean anteriores a los 100 recientes y deduplica IDs", () => {
    expect(supplierBatchDocumentIds(
      [{ supplier_tax_document_id: "old" }, { supplier_tax_document_id: "recent" }, { supplier_tax_document_id: "old" }, { supplier_tax_document_id: null }],
      ["recent"]
    )).toEqual(["old"]);
  });

  it("oculta lote y anulación bajo parcial y los conserva completo con permiso", () => {
    const payments = [pay({ id: "batch-payment", batchId: "L1" }), pay({ id: "single" })];
    const partial = prepareSupplierPaymentHistory(groupSupplierPayments(payments, true).history, true, true);
    expect(partial.entries.map((entry) => entry.type)).toEqual(["single"]);
    expect(partial.canVoidBatches).toBe(false);

    const completeWithPermission = prepareSupplierPaymentHistory(groupSupplierPayments(payments).history, false, true);
    expect(completeWithPermission.entries.map((entry) => entry.type)).toEqual(["batch", "single"]);
    expect(completeWithPermission.canVoidBatches).toBe(true);
    expect(prepareSupplierPaymentHistory(groupSupplierPayments(payments).history, false, false).canVoidBatches).toBe(false);
  });
});
