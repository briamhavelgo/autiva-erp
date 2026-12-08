import { describe, expect, it } from "vitest";
import { EVENT_SOURCE_LABELS, EVENT_TYPE_LABELS, eventSourceLabel, formatRecoveryResult, isAccountingRecoveryResult, retryFailedEventsLabel } from "@/lib/accounting-recovery";

describe("retryFailedEventsLabel", () => {
  it("dice cuántos eventos procesa la pulsación y avisa cuando hay más que el lote", () => {
    expect(retryFailedEventsLabel(1)).toBe("Reintentar el evento fallido");
    expect(retryFailedEventsLabel(6)).toBe("Reintentar los 6 eventos fallidos");
    expect(retryFailedEventsLabel(25)).toBe("Reintentar los 25 eventos fallidos");
    expect(retryFailedEventsLabel(31)).toBe("Reintentar 25 de 31 eventos fallidos");
    expect(retryFailedEventsLabel(31, 10)).toBe("Reintentar 10 de 31 eventos fallidos");
  });
});

describe("formatRecoveryResult", () => {
  it("explica límite, concurrencia y que los reintentos posteriores empiezan otra vez por antigüedad", () => {
    expect(formatRecoveryResult({
      failed_at_start: 31,
      attempted: 25,
      recovered: 20,
      still_failed: 11,
      not_attempted_limit: 6,
      skipped_concurrent: 0,
      batch_limit: 25
    })).toContain("puede volver a intentar los mismos eventos fallidos más antiguos");
  });

  it("distingue eventos omitidos por procesamiento concurrente", () => {
    expect(formatRecoveryResult({
      failed_at_start: 4,
      attempted: 2,
      recovered: 1,
      still_failed: 3,
      not_attempted_limit: 0,
      skipped_concurrent: 2,
      batch_limit: 25
    })).toContain("omitidos por otro procesamiento");
  });

  it("no afirma recuperación cuando todos los intentos siguen fallidos", () => {
    expect(formatRecoveryResult({
      failed_at_start: 2,
      attempted: 2,
      recovered: 0,
      still_failed: 2,
      not_attempted_limit: 0,
      skipped_concurrent: 0,
      batch_limit: 25
    })).toContain("siguen fallidos");
  });
});

it("valida la respuesta completa del RPC y traduce eventos y fuentes", () => {
  expect(isAccountingRecoveryResult({
    failed_at_start: 0, attempted: 0, recovered: 0, still_failed: 0,
    not_attempted_limit: 0, skipped_concurrent: 0, batch_limit: 25
  })).toBe(true);
  expect(isAccountingRecoveryResult({ attempted: -1 })).toBe(false);
  expect(EVENT_TYPE_LABELS.sale_credit).toBe("Venta a crédito");
  expect(eventSourceLabel("sale_order", { sale_order: "Orden de venta" })).toBe("Orden de venta");
  expect(eventSourceLabel("invoice_revenue", EVENT_SOURCE_LABELS)).toBe("Ingreso de factura");
  expect(eventSourceLabel("unknown_source", {})).toBe("Unknown Source");
});
