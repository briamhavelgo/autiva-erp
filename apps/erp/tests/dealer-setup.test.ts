import { describe, expect, it } from "vitest";
import { dealerSetupRedirect } from "@autiva/auth/setup";

describe("dealerSetupRedirect", () => {
  it("does not redirect a dealer that completed setup", () => {
    expect(dealerSetupRedirect("owner", { setup_completed_at: "2026-10-23T00:00:00.000Z" })).toBeNull();
    expect(dealerSetupRedirect("manager", { setup_completed_at: "2026-10-23T00:00:00.000Z" })).toBeNull();
  });

  it("sends the owner to /setup while the dealer is pending", () => {
    expect(dealerSetupRedirect("owner", { setup_completed_at: null })).toBe("/setup");
  });

  it("sends every other role to the pending screen", () => {
    expect(dealerSetupRedirect("admin", { setup_completed_at: null })).toBe("/setup/pending");
    expect(dealerSetupRedirect("sales", { setup_completed_at: null })).toBe("/setup/pending");
    expect(dealerSetupRedirect("finance", { setup_completed_at: null })).toBe("/setup/pending");
  });

  it("does not redirect users without a dealer", () => {
    expect(dealerSetupRedirect("owner", null)).toBeNull();
    expect(dealerSetupRedirect(null, null)).toBeNull();
  });
});
