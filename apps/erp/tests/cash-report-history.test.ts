import { describe, expect, it } from "vitest";
import {
  CASH_REPORT_EVENT_LABELS,
  isCashReportEventKind,
  parseReopenReason,
  pendingReopen,
  sortCashReportEvents,
  type CashReportEvent
} from "../src/lib/compliance-panel";

function event(overrides: Partial<CashReportEvent> = {}): CashReportEvent {
  return {
    event: "recorded",
    status: "not_required",
    reportedOn: null,
    reference: null,
    amountUsd: 16000,
    note: "El cobro fue una devolución",
    reason: null,
    actorName: "Marta Oficial",
    createdAt: "2026-12-10T15:00:00Z",
    ...overrides
  };
}

describe("parseReopenReason", () => {
  it("acepta un motivo y le quita los espacios", () => {
    expect(parseReopenReason("  Llegó otro cobro en efectivo  ")).toEqual({ reason: "Llegó otro cobro en efectivo" });
  });

  it("pide un motivo de al menos 5 caracteres", () => {
    expect(parseReopenReason("")).toHaveProperty("error");
    expect(parseReopenReason("   ")).toHaveProperty("error");
    expect(parseReopenReason("abc")).toHaveProperty("error");
    expect(parseReopenReason("abcde")).toEqual({ reason: "abcde" });
  });

  it("no acepta más de 300 caracteres", () => {
    expect(parseReopenReason("a".repeat(300))).toEqual({ reason: "a".repeat(300) });
    expect(parseReopenReason("a".repeat(301))).toHaveProperty("error");
  });

  it("rechaza lo que no es texto", () => {
    expect(parseReopenReason(null)).toHaveProperty("error");
    expect(parseReopenReason(undefined)).toHaveProperty("error");
    expect(parseReopenReason(42)).toHaveProperty("error");
  });
});

describe("eventos del registro", () => {
  it("todos los eventos tienen su texto", () => {
    for (const kind of ["recorded", "updated", "reopened"] as const) expect(CASH_REPORT_EVENT_LABELS[kind]).toBeTruthy();
  });

  it("reconoce solo los eventos conocidos", () => {
    expect(isCashReportEventKind("reopened")).toBe(true);
    expect(isCashReportEventKind("deleted")).toBe(false);
    expect(isCashReportEventKind(null)).toBe(false);
  });

  it("ordena del más nuevo al más viejo sin alterar la lista original", () => {
    const events = [
      event({ createdAt: "2026-12-10T15:00:00Z" }),
      event({ event: "reopened", reason: "Otro cobro", createdAt: "2026-12-12T15:00:00Z" }),
      event({ event: "updated", createdAt: "2026-12-11T15:00:00Z" })
    ];
    const sorted = sortCashReportEvents(events);
    expect(sorted.map((item) => item.event)).toEqual(["reopened", "updated", "recorded"]);
    expect(events[0]?.event).toBe("recorded");
  });
});

describe("pendingReopen", () => {
  const reopened = event({ event: "reopened", reason: "Llegó un segundo cobro", createdAt: "2026-12-12T15:00:00Z" });

  it("devuelve la reapertura si es lo último que pasó con la operación", () => {
    expect(pendingReopen([event(), reopened])).toBe(reopened);
  });

  it("la encuentra aunque los eventos lleguen sin ordenar", () => {
    expect(pendingReopen([reopened, event()])).toBe(reopened);
  });

  it("no devuelve nada si después se volvió a registrar", () => {
    const again = event({ event: "recorded", status: "sent", reportedOn: "2026-12-15", createdAt: "2026-12-15T15:00:00Z" });
    expect(pendingReopen([event(), reopened, again])).toBeNull();
  });

  it("no devuelve nada sin eventos o sin reapertura", () => {
    expect(pendingReopen([])).toBeNull();
    expect(pendingReopen([event(), event({ event: "updated", createdAt: "2026-12-11T15:00:00Z" })])).toBeNull();
  });
});
