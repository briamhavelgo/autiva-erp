import { describe, expect, it } from "vitest";
import { REMOVAL_REASON_MAX, RETENTION_NOTICE, RETENTION_YEARS, parseRemovalReason } from "@/lib/retention";

describe("parseRemovalReason", () => {
  it("acepta un motivo y limpia los espacios", () => {
    expect(parseRemovalReason("  Se cargó   el archivo equivocado ")).toEqual({ reason: "Se cargó el archivo equivocado" });
  });

  it("exige un motivo de al menos 5 caracteres", () => {
    expect(parseRemovalReason("")).toHaveProperty("error");
    expect(parseRemovalReason("    ")).toHaveProperty("error");
    expect(parseRemovalReason("no")).toHaveProperty("error");
    expect(parseRemovalReason(null)).toHaveProperty("error");
    expect(parseRemovalReason(undefined)).toHaveProperty("error");
    expect(parseRemovalReason("error")).toEqual({ reason: "error" });
  });

  it("rechaza un motivo más largo que el permitido", () => {
    expect(parseRemovalReason("x".repeat(REMOVAL_REASON_MAX))).toEqual({ reason: "x".repeat(REMOVAL_REASON_MAX) });
    expect(parseRemovalReason("x".repeat(REMOVAL_REASON_MAX + 1))).toHaveProperty("error");
  });
});

describe("aviso de conservación", () => {
  it("cita el plazo y el artículo de la norma", () => {
    expect(RETENTION_YEARS).toBe(10);
    expect(RETENTION_NOTICE).toContain("10 años");
    expect(RETENTION_NOTICE).toContain("art. 33");
  });
});
