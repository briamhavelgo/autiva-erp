import { describe, expect, it } from "vitest";
import { buildCashReportAlerts, buildKycAlerts, buildProsecutorAlerts, buildRosAlerts, reachesCashThreshold, summarizeCashActs, usdEquivalent, type CashPayment, type KycAlertProfile } from "@/lib/compliance-alerts";

const DATE = "2026-12-15";
const config = { cashReportThresholdUsd: 15000, referenceExchangeRate: null as number | null };

function cash(overrides: Partial<CashPayment> = {}): CashPayment {
  return { actKey: "orden-1", orderNo: "OV-2026-0001", customerId: "cliente-1", customerName: "Pedro Jiménez", date: "2026-12-14", currency: "USD", amount: 5000, exchangeRate: null, ...overrides };
}

describe("equivalente en dólares de un cobro en efectivo", () => {
  it("un cobro en dólares ya está en dólares", () => {
    expect(usdEquivalent(cash({ amount: 9000 }), null)).toBe(9000);
  });

  it("convierte pesos con el tipo de cambio de la orden antes que con el de referencia", () => {
    expect(usdEquivalent(cash({ currency: "DOP", amount: 600000, exchangeRate: 60 }), 50)).toBe(10000);
    expect(usdEquivalent(cash({ currency: "DOP", amount: 600000 }), 50)).toBe(12000);
  });

  it("sin ningún tipo de cambio no adivina", () => {
    expect(usdEquivalent(cash({ currency: "DOP", amount: 600000 }), null)).toBeNull();
    expect(usdEquivalent(cash({ currency: "DOP", amount: 600000, exchangeRate: 0 }), 0)).toBeNull();
  });
});

describe("efectivo por operación", () => {
  it("suma los cobros de una operación y recuerda el rango de fechas y el cliente", () => {
    const [act, ...rest] = summarizeCashActs(
      [cash({ amount: 6000, date: "2026-12-10" }), cash({ amount: 4500.256, date: "2026-12-14" }), cash({ amount: 1000, date: "2026-12-01" })],
      null
    );
    expect(rest).toEqual([]);
    expect(act).toMatchObject({ actKey: "orden-1", orderNo: "OV-2026-0001", customerId: "cliente-1", usd: 11500.26, unconverted: 0, firstDate: "2026-12-01", lastDate: "2026-12-14" });
  });

  it("separa las operaciones y cuenta los cobros en pesos que no se pueden convertir", () => {
    const acts = summarizeCashActs(
      [cash({ actKey: "a", amount: 100 }), cash({ actKey: "b", currency: "DOP", amount: 900000 }), cash({ actKey: "b", currency: "DOP", amount: 1000, exchangeRate: 60 })],
      null
    );
    expect(acts.map((act) => act.actKey)).toEqual(["a", "b"]);
    expect(acts[1]).toMatchObject({ usd: 16.67, unconverted: 1 });
  });

  it("el umbral se alcanza con el total exacto", () => {
    expect(reachesCashThreshold({ usd: 15000 }, 15000)).toBe(true);
    expect(reachesCashThreshold({ usd: 14999.99 }, 15000)).toBe(false);
  });
});

describe("alerta de efectivo desde el umbral (art. 34)", () => {
  it("avisa cuando el efectivo de una operación llega al umbral, incluso exacto", () => {
    const alerts = buildCashReportAlerts([cash({ amount: 15000 })], config, DATE);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "cash_report_due",
      link: "/sales/orden-1",
      app: "erp",
      dedupe_key: "cash-report:orden-1"
    });
    expect(alerts[0]!.title).toContain("OV-2026-0001");
    expect(alerts[0]!.body).toContain("US$15,000.00");
  });

  it("no avisa por debajo del umbral", () => {
    expect(buildCashReportAlerts([cash({ amount: 14999.99 })], config, DATE)).toEqual([]);
  });

  it("suma los pagos parciales de una misma operación y avisa una sola vez", () => {
    const alerts = buildCashReportAlerts([cash({ amount: 6000 }), cash({ amount: 5000 }), cash({ amount: 4000 })], config, DATE);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.body).toContain("US$15,000.00");
  });

  it("no mezcla el efectivo de operaciones distintas ni de clientes distintos", () => {
    const alerts = buildCashReportAlerts([cash({ actKey: "a", amount: 9000 }), cash({ actKey: "b", amount: 9000 })], config, DATE);
    expect(alerts).toEqual([]);
  });

  it("la clave es la operación, no el día: un cobro posterior no repite el aviso", () => {
    const first = buildCashReportAlerts([cash({ amount: 16000 })], config, "2026-12-15");
    const later = buildCashReportAlerts([cash({ amount: 16000 }), cash({ amount: 3000 })], config, "2026-12-20");
    expect(later[0]!.dedupe_key).toBe(first[0]!.dedupe_key);
  });

  it("respeta el umbral configurado por el concesionario", () => {
    expect(buildCashReportAlerts([cash({ amount: 9000 })], { ...config, cashReportThresholdUsd: 8000 }, DATE)).toHaveLength(1);
  });

  it("convierte los pesos con el tipo de cambio de referencia", () => {
    const rate = { ...config, referenceExchangeRate: 60 };
    expect(buildCashReportAlerts([cash({ currency: "DOP", amount: 900000 })], rate, DATE)).toHaveLength(1);
    expect(buildCashReportAlerts([cash({ currency: "DOP", amount: 899000 })], rate, DATE)).toEqual([]);
  });

  it("avisa aparte cuando hay efectivo en pesos que no se puede evaluar", () => {
    const alerts = buildCashReportAlerts([cash({ currency: "DOP", amount: 900000 }), cash({ actKey: "b", currency: "DOP", amount: 100000 })], config, DATE);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "cash_rate_missing",
      link: "/settings/compliance",
      dedupe_key: `cash-rate-missing:${DATE}`
    });
    expect(alerts[0]!.title).toContain("2 operaciones");
  });

  it("si lo convertible ya llega al umbral avisa del reporte y menciona los cobros sin convertir", () => {
    const alerts = buildCashReportAlerts([cash({ amount: 15000 }), cash({ currency: "DOP", amount: 50000 })], config, DATE);
    expect(alerts.map((alert) => alert.type)).toEqual(["cash_report_due"]);
    expect(alerts[0]!.body).toContain("1 cobro en pesos");
  });

  it("ignora los cobros sin monto", () => {
    expect(buildCashReportAlerts([cash({ amount: 0 }), cash({ amount: -5 })], config, DATE)).toEqual([]);
  });
});

function profile(overrides: Partial<KycAlertProfile> = {}): KycAlertProfile {
  return { customerId: "c1", customerName: "Pedro Jiménez", nextReviewOn: "2027-12-15", isPep: false, pepApproved: false, ...overrides };
}

describe("alertas de revisión de la ficha KYC (art. 27)", () => {
  it("avisa de una revisión vencida con la fecha de vencimiento en la clave", () => {
    const alerts = buildKycAlerts([profile({ nextReviewOn: "2026-12-14" })], DATE);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "kyc_review_overdue",
      link: "/customers/c1/kyc",
      dedupe_key: "kyc-review-overdue:c1:2026-12-14"
    });
    expect(alerts[0]!.body).toContain("14/12/2026");
  });

  it("revisar la ficha cambia la fecha y, con ella, la clave de la alerta", () => {
    const before = buildKycAlerts([profile({ nextReviewOn: "2026-12-14" })], DATE)[0]!.dedupe_key;
    const after = buildKycAlerts([profile({ nextReviewOn: "2026-12-14" })], "2028-01-01")[0]!.dedupe_key;
    const reviewed = buildKycAlerts([profile({ nextReviewOn: "2027-12-14" })], "2028-01-01")[0]!.dedupe_key;
    expect(after).toBe(before);
    expect(reviewed).not.toBe(before);
  });

  it("avisa de una revisión próxima dentro de 30 días, no antes", () => {
    expect(buildKycAlerts([profile({ nextReviewOn: "2027-01-14" })], DATE)[0]).toMatchObject({ type: "kyc_review_soon" });
    expect(buildKycAlerts([profile({ nextReviewOn: "2027-01-15" })], DATE)).toEqual([]);
  });

  it("una revisión que vence hoy todavía no está vencida", () => {
    expect(buildKycAlerts([profile({ nextReviewOn: DATE })], DATE)[0]).toMatchObject({ type: "kyc_review_soon" });
  });

  it("una ficha sin fecha de revisión no genera aviso de revisión", () => {
    expect(buildKycAlerts([profile({ nextReviewOn: null })], DATE)).toEqual([]);
  });

  it("avisa de un PEP sin aprobación una sola vez, aunque la revisión esté al día", () => {
    const alerts = buildKycAlerts([profile({ isPep: true })], DATE);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "kyc_pep_pending", dedupe_key: "kyc-pep-pending:c1" });
  });

  it("un PEP aprobado no genera aviso de aprobación", () => {
    expect(buildKycAlerts([profile({ isPep: true, pepApproved: true })], DATE)).toEqual([]);
  });

  it("un PEP con la revisión vencida genera los dos avisos", () => {
    const types = buildKycAlerts([profile({ isPep: true, nextReviewOn: "2026-01-01" })], DATE).map((alert) => alert.type);
    expect(types).toEqual(["kyc_review_overdue", "kyc_pep_pending"]);
  });
});

describe("aviso de plazo de operaciones sospechosas (art. 36 y 39)", () => {
  const today = "2026-12-16"; // miércoles

  it("no avisa si no hay casos o si todavía falta tiempo", () => {
    expect(buildRosAlerts([], today)).toEqual([]);
    // El 25 de diciembre es feriado: un plazo que sin feriados ya venció, con el feriado vence hoy.
    expect(buildRosAlerts([{ operationOn: "2026-12-18" }], "2026-12-28")[0]?.type).toBe("ros_deadline_overdue");
    expect(buildRosAlerts([{ operationOn: "2026-12-18" }], "2026-12-28", new Set(["2026-12-25"]))[0]?.type).toBe("ros_deadline_soon");
    expect(buildRosAlerts([{ operationOn: "2026-12-14" }], today)).toEqual([]);
  });

  it("avisa de los casos por vencer, uno al día y sin nombrar al cliente", () => {
    const alerts = buildRosAlerts([{ operationOn: "2026-12-10" }, { operationOn: "2026-12-11" }], today);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "ros_deadline_soon", link: "/compliance/ros", app: "erp", dedupe_key: "ros-deadline:2026-12-16" });
    expect(alerts[0]!.body).toContain("2 casos por vencer");
  });

  it("si alguno ya venció el aviso lo dice primero", () => {
    const [alert] = buildRosAlerts([{ operationOn: "2026-12-01" }, { operationOn: "2026-12-10" }], today);
    expect(alert).toMatchObject({ type: "ros_deadline_overdue", title: "Operaciones sospechosas con el plazo vencido" });
    expect(alert!.body).toContain("un caso con el plazo de 5 días hábiles vencido y un caso por vencer");
  });

  it("recuerda que no se le dice al cliente", () => {
    const [alert] = buildRosAlerts([{ operationOn: "2026-12-01" }], today);
    expect(alert!.body).toContain("art. 39");
  });
});

describe("aviso de notificación al Ministerio Público (art. 40)", () => {
  it("no avisa si no hay casos pendientes", () => {
    expect(buildProsecutorAlerts(0, "2026-12-16")).toEqual([]);
  });

  it("un aviso diario, sin nombrar al cliente", () => {
    const [alert] = buildProsecutorAlerts(2, "2026-12-16");
    expect(alert).toMatchObject({ type: "ros_prosecutor_pending", link: "/compliance/ros", app: "erp", dedupe_key: "ros-prosecutor:2026-12-16" });
    expect(alert!.body).toContain("2 casos");
    expect(alert!.body).toContain("art. 40");
    expect(alert!.body).toContain("art. 39");
  });

  it("habla en singular con un solo caso", () => {
    expect(buildProsecutorAlerts(1, "2026-12-16")[0]!.body).toContain("un caso");
  });
});
