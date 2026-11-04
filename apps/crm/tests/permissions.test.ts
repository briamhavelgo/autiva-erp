import { describe, expect, it } from "vitest";
import { canAccessCRM } from "@/lib/permissions";

describe("CRM plan access", () => {
  it("requires both a CRM role and the pro plan", () => {
    expect(canAccessCRM("sales", "starter")).toBe(false);
    expect(canAccessCRM("sales", "pro")).toBe(true);
    expect(canAccessCRM("finance", "pro")).toBe(false);
  });
});
