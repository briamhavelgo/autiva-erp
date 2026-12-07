import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(), adminRpc: vi.fn(), logAudit: vi.fn(), revalidatePath: vi.fn(), allowed: true
}));

function query(result: () => { data?: unknown; error?: { message: string } | null }) {
  const self: Record<string, unknown> = {};
  self.select = () => self;
  self.eq = () => self;
  self.limit = () => self;
  self.maybeSingle = async () => result();
  return self;
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: mocks.serverFrom }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => mocks.allowed
      ? action(formData, "dealer-1", "user-1")
      : Promise.resolve({ error: "Acceso denegado. No tienes permisos para este módulo." })
}));

import { registerReceiptAction, voidReceiptAction } from "@/app/(dashboard)/finance/actions";

const RECEIPT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RECEIVABLE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const INSTALLMENT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const BOX = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const BANK = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function form(values: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) result.set(key, value);
  return result;
}

const receiptForm = (lines: unknown, extra: Record<string, string> = {}) =>
  form({ receipt_id: RECEIPT, receivable_id: RECEIVABLE, amortization_id: INSTALLMENT, paid_at: "2026-10-02", itbis_retained: "0", lines: JSON.stringify(lines), ...extra });

describe("registerReceiptAction: recibo con varias formas de pago", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowed = true;
    mocks.adminRpc.mockResolvedValue({ data: { receipt_id: RECEIPT, created: true }, error: null });
    mocks.serverFrom.mockImplementation((table: string) => query(() =>
      table === "receivables"
        ? { data: { id: RECEIVABLE, status: "active" }, error: null }
        : { data: { id: INSTALLMENT, status: "pending", amount: 300, paid_amount: 0 }, error: null }
    ));
  });

  it("manda todas las líneas en una sola llamada y aplica el destino de cada forma de pago", async () => {
    const result = await registerReceiptAction({}, receiptForm([
      { method: "cash", amount: 100, cash_box_id: BOX, bank_account_id: BANK, reference: "ignorada" },
      { method: "check", amount: 50.5, bank_account_id: BANK, reference: " CH-1 " }
    ], { itbis_retained: "10", note: "Pago mixto" }));

    expect(result).toEqual({ success: "Cobro registrado con varias formas de pago" });
    expect(mocks.adminRpc).toHaveBeenCalledTimes(1);
    const [name, args] = mocks.adminRpc.mock.calls[0]!;
    expect(name).toBe("record_receivable_receipt");
    expect(args).toMatchObject({ p_dealer_id: "dealer-1", p_actor_id: "user-1", p_receipt_id: RECEIPT, p_receivable_id: RECEIVABLE, p_amortization_id: INSTALLMENT, p_payment_date: "2026-10-02", p_note: "Pago mixto", p_itbis_retained: 10 });
    expect(args.p_lines).toHaveLength(2);
    expect(args.p_lines[0]).toMatchObject({ method: "cash", amount: 100, cash_box_id: BOX, bank_account_id: null, reference: null });
    expect(args.p_lines[1]).toMatchObject({ method: "check", amount: 50.5, cash_box_id: null, bank_account_id: BANK, reference: "CH-1" });
    expect(args.p_lines[0].payment_id).not.toBe(args.p_lines[1].payment_id);
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "receivable_receipt", entityId: RECEIPT }));
  });

  it("reintentar el mismo recibo manda los mismos identificadores de línea y no duplica auditoría", async () => {
    const lines = [{ method: "cash", amount: 100, cash_box_id: BOX }, { method: "transfer", amount: 20, bank_account_id: BANK }];
    mocks.adminRpc
      .mockResolvedValueOnce({ data: { receipt_id: RECEIPT, created: true }, error: null })
      .mockResolvedValueOnce({ data: { receipt_id: RECEIPT, created: false }, error: null });

    expect(await registerReceiptAction({}, receiptForm(lines))).toEqual({ success: "Cobro registrado con varias formas de pago" });
    expect(await registerReceiptAction({}, receiptForm(lines))).toEqual({ success: "Cobro registrado con varias formas de pago" });
    const first = mocks.adminRpc.mock.calls[0]![1].p_lines.map((line: { payment_id: string }) => line.payment_id);
    const second = mocks.adminRpc.mock.calls[1]![1].p_lines.map((line: { payment_id: string }) => line.payment_id);
    expect(second).toEqual(first);
    expect(mocks.logAudit).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entity: "receivable_receipt", entityId: RECEIPT }));
  });

  it("rechaza ITBIS retenido con más de dos decimales o fuera de rango sin llamar al RPC ni auditar", async () => {
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10, cash_box_id: BOX }], { itbis_retained: "10.005" })))
      .toHaveProperty("error");
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10, cash_box_id: BOX }], { itbis_retained: "1000000000000" })))
      .toHaveProperty("error");
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 1000000000000, cash_box_id: BOX }])))
      .toHaveProperty("error");
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10, cash_box_id: BOX }], { itbis_retained: "999999999999.98001" })))
      .toHaveProperty("error");
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: "999999999999.98001", cash_box_id: BOX }])))
      .toHaveProperty("error");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("permite reintentar un recibo existente aunque la cuota y la cuenta ya hayan quedado saldadas, sin re-auditar", async () => {
    mocks.adminRpc.mockResolvedValue({ data: { receipt_id: RECEIPT, created: false }, error: null });
    mocks.serverFrom.mockImplementation((table: string) => query(() => {
      if (table === "receivables") return { data: { id: RECEIVABLE, status: "paid" }, error: null };
      if (table === "amortizations") return { data: { id: INSTALLMENT, status: "paid", amount: 300, paid_amount: 300 }, error: null };
      if (table === "payments") return { data: { id: "pay-1" }, error: null };
      return { data: null, error: null };
    }));

    const result = await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 300, cash_box_id: BOX }]));
    expect(result).toEqual({ success: "Cobro registrado" });
    expect(mocks.adminRpc).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("permite que un recibo histórico en cuenta saldada llegue al RPC y devuelva el aviso de consultar estado", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: null,
      error: { message: "Receipt installment selection mode cannot be verified; consult current receipt state" }
    });
    mocks.serverFrom.mockImplementation((table: string) => query(() => {
      if (table === "receivables") return { data: { id: RECEIVABLE, status: "paid" }, error: null };
      if (table === "amortizations") return { data: { id: INSTALLMENT, status: "paid", amount: 300, paid_amount: 300 }, error: null };
      if (table === "payments") return { data: { id: "pay-legacy" }, error: null };
      return { data: null, error: null };
    }));

    const result = await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 300, cash_box_id: BOX }]));
    expect(result).toEqual({
      error: "No se puede verificar cómo se registró este recibo histórico: consulta el estado actual de la cuenta antes de reintentar"
    });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("informa consultar estado cuando un recibo histórico no permite verificar su modalidad y no audita", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: null,
      error: { message: "Receipt installment selection mode cannot be verified; consult current receipt state" }
    });
    const result = await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 40, cash_box_id: BOX }]));
    expect(result).toEqual({
      error: "No se puede verificar cómo se registró este recibo histórico: consulta el estado actual de la cuenta antes de reintentar"
    });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("un cobro de una sola forma de pago también es un recibo", async () => {
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 40, cash_box_id: BOX }]))).toEqual({ success: "Cobro registrado" });
    expect(mocks.adminRpc.mock.calls[0]![0]).toBe("record_receivable_receipt");
  });

  it("pide la caja o el banco que corresponde a cada línea, indicando cuál", async () => {
    const noBox = await registerReceiptAction({}, receiptForm([{ method: "transfer", amount: 10, bank_account_id: BANK }, { method: "cash", amount: 10 }]));
    expect(noBox).toEqual({ error: "Forma de pago 2: selecciona la caja donde entra el efectivo" });
    const noBank = await registerReceiptAction({}, receiptForm([{ method: "check", amount: 10 }]));
    expect(noBank).toEqual({ error: "selecciona la cuenta bancaria donde entra el cobro" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza un recibo sin líneas, con más de diez o con montos inválidos", async () => {
    expect(await registerReceiptAction({}, receiptForm([]))).toEqual({ error: "Agrega al menos una forma de pago" });
    const eleven = Array.from({ length: 11 }, () => ({ method: "cash", amount: 1, cash_box_id: BOX }));
    expect(await registerReceiptAction({}, receiptForm(eleven))).toEqual({ error: "Un recibo admite hasta diez formas de pago" });
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 0, cash_box_id: BOX }]))).toHaveProperty("error");
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10.005, cash_box_id: BOX }]))).toEqual({ error: "el monto admite hasta dos decimales" });
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10, cash_box_id: BOX }], { lines: "no es json" }))).toEqual({ error: "Las formas de pago del cobro no son válidas" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("traduce el error de la base y no audita un recibo que no se guardó", async () => {
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "Receipt exceeds the pending installment balance" } });
    const result = await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 400, cash_box_id: BOX }]));
    expect(result).toEqual({ error: "El cobro (más el ITBIS retenido) supera el saldo pendiente de la cuota" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("no cobra una cuenta cerrada ni una cuota saldada", async () => {
    mocks.serverFrom.mockImplementation((table: string) => query(() =>
      table === "receivables" ? { data: { id: RECEIVABLE, status: "paid" }, error: null } : { data: null, error: null }
    ));
    expect(await registerReceiptAction({}, receiptForm([{ method: "cash", amount: 10, cash_box_id: BOX }]))).toEqual({ error: "La cuenta por cobrar está cerrada y no admite cobros" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
});

describe("voidReceiptAction: recibo completo o cobro suelto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowed = true;
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
  });

  it("anula el recibo completo cuando recibe el recibo", async () => {
    const result = await voidReceiptAction({}, form({ receipt_id: RECEIPT, receivable_id: RECEIVABLE, reason: "Recibo duplicado" }));
    expect(result).toMatchObject({ success: expect.stringContaining("Recibo anulado") });
    expect(mocks.adminRpc).toHaveBeenCalledWith("void_receivable_receipt", { p_dealer_id: "dealer-1", p_actor_id: "user-1", p_receipt_id: RECEIPT, p_reason: "Recibo duplicado" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/finance/receivables/${RECEIVABLE}`);
  });

  it("anula un cobro suelto anterior con el cobro", async () => {
    await voidReceiptAction({}, form({ payment_id: RECEIPT, receivable_id: RECEIVABLE, reason: "Cobro duplicado" }));
    expect(mocks.adminRpc).toHaveBeenCalledWith("void_receivable_payment", expect.objectContaining({ p_payment_id: RECEIPT }));
  });

  it("exige un motivo y un identificador válido", async () => {
    expect(await voidReceiptAction({}, form({ receipt_id: RECEIPT, reason: "no" }))).toEqual({ error: "Indica un motivo de al menos cinco caracteres" });
    expect(await voidReceiptAction({}, form({ receipt_id: "x", reason: "Motivo válido" }))).toEqual({ error: "Recibo no encontrado" });
    expect(await voidReceiptAction({}, form({ reason: "Motivo válido" }))).toEqual({ error: "Cobro no encontrado" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
});
