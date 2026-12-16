import { describe, expect, it } from "vitest";
import type { CashAct, KycAlertProfile } from "@/lib/compliance-alerts";
import {
  buildCashPanel,
  buildKycPanel,
  panelCounters,
  parseCashRange,
  parseCashReportDecision,
  type CashReportRecord
} from "@/lib/compliance-panel";

const TODAY = "2026-12-16";

function act(overrides: Partial<CashAct> = {}): CashAct {
  return {
    actKey: "orden-1",
    orderNo: "OV-0001",
    customerId: "cliente-1",
    customerName: "Pedro Jiménez",
    usd: 16000,
    unconverted: 0,
    firstDate: "2026-12-10",
    lastDate: "2026-12-12",
    ...overrides
  };
}

function record(overrides: Partial<CashReportRecord> = {}): CashReportRecord {
  return { saleOrderId: "orden-1", status: "sent", reportedOn: "2026-12-14", reference: "UAF-1", amountUsd: 16000, note: null, updatedAt: "2026-12-14T15:00:00Z", ...overrides };
}

describe("panel de efectivo", () => {
  it("lista como pendiente la operación que llega al umbral y no tiene registro", () => {
    const panel = buildCashPanel([act()], [], 15000, new Set(["cliente-1"]));
    expect(panel.rows).toHaveLength(1);
    expect(panel.rows[0]).toMatchObject({ state: "pending", record: null, hasKyc: true });
  });

  it("no lista las operaciones por debajo del umbral", () => {
    const panel = buildCashPanel([act({ usd: 14999.99 })], [], 15000, new Set());
    expect(panel.rows).toEqual([]);
    expect(panel.withoutRate).toEqual([]);
  });

  it("muestra el estado de lo ya registrado, aunque el efectivo hoy quede por debajo del umbral", () => {
    const panel = buildCashPanel([act({ usd: 9000 })], [record()], 15000, new Set());
    expect(panel.rows[0]).toMatchObject({ state: "sent" });
    expect(panel.rows[0]!.record?.reference).toBe("UAF-1");
  });

  it("distingue una operación revisada que no se reporta", () => {
    const panel = buildCashPanel([act()], [record({ status: "not_required", reportedOn: null, reference: null, note: "Era una devolución" })], 15000, new Set());
    expect(panel.rows[0]).toMatchObject({ state: "not_required" });
  });

  it("avisa si el cliente no tiene ficha KYC y marca las operaciones sin cliente", () => {
    const panel = buildCashPanel([act(), act({ actKey: "orden-2", orderNo: "OV-0002", customerId: null })], [], 15000, new Set());
    expect(panel.rows.find((row) => row.act.actKey === "orden-1")?.hasKyc).toBe(false);
    expect(panel.rows.find((row) => row.act.actKey === "orden-2")?.hasKyc).toBeNull();
  });

  it("pone primero lo pendiente y dentro de cada grupo lo más reciente", () => {
    const panel = buildCashPanel(
      [
        act({ actKey: "a", orderNo: "OV-A", lastDate: "2026-12-01" }),
        act({ actKey: "b", orderNo: "OV-B", lastDate: "2026-12-15" }),
        act({ actKey: "c", orderNo: "OV-C", lastDate: "2026-12-16" }),
        act({ actKey: "d", orderNo: "OV-D", lastDate: "2026-12-05" })
      ],
      [record({ saleOrderId: "c" }), record({ saleOrderId: "d" })],
      15000,
      new Set()
    );
    expect(panel.rows.map((row) => row.act.orderNo)).toEqual(["OV-B", "OV-A", "OV-C", "OV-D"]);
  });

  it("separa las operaciones en pesos que no se pueden medir por falta de tipo de cambio", () => {
    const panel = buildCashPanel([act({ actKey: "p", orderNo: "OV-P", usd: 0, unconverted: 2 }), act({ actKey: "q", usd: 2000, unconverted: 1, orderNo: "OV-Q" })], [], 15000, new Set());
    expect(panel.rows).toEqual([]);
    expect(panel.withoutRate.map((item) => item.orderNo).sort()).toEqual(["OV-P", "OV-Q"]);
  });

  it("una operación sin tipo de cambio que ya tiene registro no se vuelve a mencionar", () => {
    const panel = buildCashPanel([act({ usd: 0, unconverted: 1 })], [record({ status: "not_required", reportedOn: null, reference: null, note: "Revisada" })], 15000, new Set());
    expect(panel.withoutRate).toEqual([]);
    expect(panel.rows).toHaveLength(1);
  });
});

function profile(overrides: Partial<KycAlertProfile> = {}): KycAlertProfile {
  return { customerId: "c1", customerName: "Ana Díaz", nextReviewOn: "2027-06-01", isPep: false, pepApproved: false, ...overrides };
}

describe("panel de fichas KYC", () => {
  it("solo muestra lo que necesita atención", () => {
    const rows = buildKycPanel(
      [
        profile({ customerId: "al-dia" }),
        profile({ customerId: "vencida", nextReviewOn: "2026-11-01" }),
        profile({ customerId: "pronto", nextReviewOn: "2026-12-30" }),
        profile({ customerId: "pep", isPep: true }),
        profile({ customerId: "pep-ok", isPep: true, pepApproved: true }),
        profile({ customerId: "sin-fecha", nextReviewOn: null })
      ],
      TODAY
    );
    expect(rows.map((row) => row.customerId)).toEqual(["vencida", "pep", "pronto"]);
  });

  it("ordena lo vencido primero, luego los PEP y al final lo que vence pronto", () => {
    const rows = buildKycPanel(
      [
        profile({ customerId: "pronto", nextReviewOn: "2026-12-20" }),
        profile({ customerId: "pep", isPep: true }),
        profile({ customerId: "vencida-b", nextReviewOn: "2026-10-15", customerName: "Beto" }),
        profile({ customerId: "vencida-a", nextReviewOn: "2026-09-01", customerName: "Alma" })
      ],
      TODAY
    );
    expect(rows.map((row) => row.customerId)).toEqual(["vencida-a", "vencida-b", "pep", "pronto"]);
  });

  it("una ficha vencida que además es PEP sin aprobar muestra las dos situaciones", () => {
    const [row] = buildKycPanel([profile({ nextReviewOn: "2026-01-01", isPep: true })], TODAY);
    expect(row).toMatchObject({ review: "overdue", pepPending: true });
  });
});

describe("contadores", () => {
  it("cuentan pendientes, fichas vencidas, por vencer y PEP", () => {
    const cash = buildCashPanel([act(), act({ actKey: "x", usd: 0, unconverted: 1 })], [], 15000, new Set());
    const kyc = buildKycPanel(
      [profile({ customerId: "1", nextReviewOn: "2026-01-01", isPep: true }), profile({ customerId: "2", nextReviewOn: "2026-12-20" }), profile({ customerId: "3", isPep: true })],
      TODAY
    );
    expect(panelCounters(cash, kyc)).toEqual({ cashPending: 1, cashWithoutRate: 1, enhancedPending: 0, kycOverdue: 1, kycSoon: 1, pepPending: 2 });
  });
});

describe("período de búsqueda", () => {
  it("acepta solo los períodos ofrecidos y usa 90 días por defecto", () => {
    expect(parseCashRange(undefined)).toBe(90);
    expect(parseCashRange("365")).toBe(365);
    expect(parseCashRange(["1825", "90"])).toBe(1825);
    expect(parseCashRange("7")).toBe(90);
    expect(parseCashRange("abc")).toBe(90);
  });
});

describe("registro de lo que se hizo con el reporte", () => {
  const sent = { status: "sent", reportedOn: "2026-12-14", reference: " UAF-9 ", note: "" };

  it("acepta un reporte enviado con su acuse", () => {
    expect(parseCashReportDecision(sent, TODAY)).toEqual({ value: { status: "sent", reportedOn: "2026-12-14", reference: "UAF-9", note: null } });
  });

  it("el acuse y la nota son opcionales al enviar", () => {
    expect(parseCashReportDecision({ ...sent, reference: null }, TODAY)).toEqual({ value: { status: "sent", reportedOn: "2026-12-14", reference: null, note: null } });
  });

  it("exige una fecha de envío válida y no futura", () => {
    expect(parseCashReportDecision({ ...sent, reportedOn: "" }, TODAY)).toEqual({ error: "Indica la fecha en que enviaste el reporte" });
    expect(parseCashReportDecision({ ...sent, reportedOn: "2026-02-30" }, TODAY)).toEqual({ error: "La fecha de envío no es válida" });
    expect(parseCashReportDecision({ ...sent, reportedOn: "2026-12-17" }, TODAY)).toEqual({ error: "La fecha de envío no puede ser futura" });
    expect(parseCashReportDecision({ ...sent, reportedOn: TODAY }, TODAY)).toHaveProperty("value");
  });

  it("una operación que no se reporta exige un motivo y descarta la fecha y el acuse", () => {
    expect(parseCashReportDecision({ status: "not_required", reportedOn: "2026-12-14", reference: "X", note: "  " }, TODAY)).toEqual({
      error: "Explica por qué no se reporta esta operación (mínimo 5 caracteres)"
    });
    expect(parseCashReportDecision({ status: "not_required", reportedOn: "2026-12-14", reference: "X", note: "Fue una devolución" }, TODAY)).toEqual({
      value: { status: "not_required", note: "Fue una devolución" }
    });
  });

  it("rechaza un estado desconocido y textos demasiado largos", () => {
    expect(parseCashReportDecision({ ...sent, status: "archived" }, TODAY)).toEqual({ error: "Elige si el reporte se envió o si no se reporta" });
    expect(parseCashReportDecision({ ...sent, status: null }, TODAY)).toHaveProperty("error");
    expect(parseCashReportDecision({ ...sent, reference: "x".repeat(121) }, TODAY)).toEqual({ error: "El número de acuse no puede superar 120 caracteres" });
    expect(parseCashReportDecision({ ...sent, note: "x".repeat(501) }, TODAY)).toEqual({ error: "La nota no puede superar 500 caracteres" });
  });
});
