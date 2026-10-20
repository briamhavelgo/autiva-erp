import { describe, expect, it } from "vitest";
import { newPasswordSchema, passwordSchema } from "@/lib/password-rules";

describe("password policy", () => {
  it("accepts a strong password", () => {
    expect(passwordSchema.safeParse("Autiva2026!").success).toBe(true);
  });

  it("rejects short passwords and missing character classes", () => {
    expect(passwordSchema.safeParse("Ab1!").success).toBe(false);
    expect(passwordSchema.safeParse("SinNumero!").success).toBe(false);
    expect(passwordSchema.safeParse("SinEspecial1").success).toBe(false);
  });

  it("requires matching confirmation for new passwords", () => {
    expect(newPasswordSchema.safeParse({ password: "Autiva2026!", confirmPassword: "Otro2026!" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ password: "Autiva2026!", confirmPassword: "Autiva2026!" }).success).toBe(true);
  });
});
