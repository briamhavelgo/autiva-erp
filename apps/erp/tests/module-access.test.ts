import { describe, expect, it } from "vitest";
import { canAccessPath } from "@/lib/module-access-path";

describe("canAccessPath", () => {
  it("bloquea módulos no permitidos para el rol", () => {
    expect(canAccessPath("sales", "/users")).toBe(false);
    expect(canAccessPath("finance", "/users")).toBe(false);
    expect(canAccessPath("sales", "/settings")).toBe(false);
    expect(canAccessPath("viewer", "/settings")).toBe(false);
    expect(canAccessPath("manager", "/settings")).toBe(false);
  });

  it("permite lectura según canViewModule", () => {
    expect(canAccessPath("viewer", "/users")).toBe(true);
    expect(canAccessPath("manager", "/audit")).toBe(true);
    expect(canAccessPath("viewer", "/inventory")).toBe(true);
    expect(canAccessPath("owner", "/settings")).toBe(true);
    expect(canAccessPath("admin", "/settings/ecf")).toBe(true);
  });

  it("cubre subrutas y no confunde prefijos parecidos", () => {
    expect(canAccessPath("finance", "/users/invitations")).toBe(false);
    expect(canAccessPath("sales", "/settings-backup")).toBe(true);
    expect(canAccessPath("sales", "/dashboard")).toBe(true);
  });
});
