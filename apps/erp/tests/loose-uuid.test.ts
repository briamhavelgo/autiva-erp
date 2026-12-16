import { describe, expect, it } from "vitest";
import { isLooseUuid } from "@/lib/loose-uuid";

describe("isLooseUuid", () => {
  it("acepta un UUID determinístico del seed (sin versión/variante RFC)", () => {
    // Cuenta de gasto sembrada por seed.sql: z.string().uuid() la rechaza (H-01).
    expect(isLooseUuid("d0000000-0000-0000-0001-000000005101")).toBe(true);
  });

  it("acepta un UUID v4 normal", () => {
    expect(isLooseUuid("9f1c9a6e-1234-4abc-8def-1234567890ab")).toBe(true);
  });

  it("rechaza vacío, basura y longitudes incorrectas", () => {
    expect(isLooseUuid("")).toBe(false);
    expect(isLooseUuid("no-un-uuid")).toBe(false);
    expect(isLooseUuid("d0000000-0000-0000-0001-00000000510")).toBe(false);
    expect(isLooseUuid("d0000000-0000-0000-0001-0000000051011")).toBe(false);
  });
});
