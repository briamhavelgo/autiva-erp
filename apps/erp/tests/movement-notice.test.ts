import { describe, expect, it } from "vitest";
import { isMovementNoticeResolved } from "@/lib/movement-notice";

const unposted = { has_journal_entry: false, record_status: "active" };

describe("isMovementNoticeResolved", () => {
  it("mantiene el aviso mientras el movimiento sigue sin asiento", () => {
    expect(isMovementNoticeResolved({ posted: false }, unposted)).toBe(false);
  });

  it("retira el aviso cuando el movimiento ya tiene asiento", () => {
    expect(isMovementNoticeResolved({ posted: false }, { ...unposted, has_journal_entry: true })).toBe(true);
  });

  it("retira el aviso cuando el movimiento se anuló", () => {
    expect(isMovementNoticeResolved({ posted: false }, { ...unposted, record_status: "voided" })).toBe(true);
  });

  it("no retira un aviso de movimiento contabilizado", () => {
    expect(isMovementNoticeResolved({ posted: true }, { ...unposted, has_journal_entry: true })).toBe(false);
  });

  it("mantiene el aviso si el movimiento aún no está en la lista cargada", () => {
    expect(isMovementNoticeResolved({ posted: false }, undefined)).toBe(false);
  });
});
