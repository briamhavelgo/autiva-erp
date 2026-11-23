import { describe, expect, it } from "vitest";
import { canAccessCRM, canAccessCRMForPlan, canEditModule, canReadDocuments, canManageUsers, canViewModule } from "@/lib/permissions";

describe("RBAC module matrix", () => {
  it("limits purchases writes to owner/admin/manager/sales", () => {
    expect(canEditModule("owner", "purchases")).toBe(true);
    expect(canEditModule("admin", "purchases")).toBe(true);
    expect(canEditModule("manager", "purchases")).toBe(true);
    expect(canEditModule("sales", "purchases")).toBe(true);
    expect(canEditModule("finance", "purchases")).toBe(false);
    expect(canEditModule("mechanic", "purchases")).toBe(false);
    expect(canEditModule("viewer", "purchases")).toBe(false);
  });

  it("keeps profitability restricted to finance roles", () => {
    expect(canViewModule("finance", "finance")).toBe(true);
    expect(canViewModule("owner", "finance")).toBe(true);
    expect(canViewModule("sales", "finance")).toBe(false);
    expect(canViewModule("mechanic", "finance")).toBe(false);
  });

  it("keeps viewers read-only and outside user management", () => {
    expect(canViewModule("viewer", "inventory")).toBe(true);
    expect(canEditModule("viewer", "inventory")).toBe(false);
    expect(canManageUsers("viewer")).toBe(false);
    expect(canManageUsers("owner")).toBe(true);
  });

  it("limits sale document reads to the roles RLS lets read them", () => {
    expect(canReadDocuments("owner")).toBe(true);
    expect(canReadDocuments("admin")).toBe(true);
    expect(canReadDocuments("manager")).toBe(true);
    expect(canReadDocuments("viewer")).toBe(true);
    expect(canReadDocuments("sales")).toBe(true);
    expect(canReadDocuments("finance")).toBe(false);
    expect(canReadDocuments("mechanic")).toBe(false);
    expect(canReadDocuments(null)).toBe(false);
  });

  it("locks CRM access to commercial roles", () => {
    expect(canAccessCRM("sales")).toBe(true);
    expect(canAccessCRM("manager")).toBe(true);
    expect(canAccessCRM("finance")).toBe(false);
    expect(canAccessCRM("mechanic")).toBe(false);
    expect(canAccessCRM(null)).toBe(false);
  });

  it("requires the pro plan for CRM access", () => {
    expect(canAccessCRMForPlan("owner", "starter")).toBe(false);
    expect(canAccessCRMForPlan("sales", "starter")).toBe(false);
    expect(canAccessCRMForPlan("sales", "pro")).toBe(true);
    expect(canAccessCRMForPlan("finance", "pro")).toBe(false);
  });
});
