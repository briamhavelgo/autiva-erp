import { describe, expect, it } from "vitest";
import {
  findDuplicateLeadContacts,
  isLeadAssignee,
  leadFormSchema,
  leadNoteSchema,
  normalizeLeadContact
} from "../src/lib/lead-validation";

describe("leadFormSchema", () => {
  it("rejects an empty name", () => {
    expect(leadFormSchema.safeParse({ name: "  " }).success).toBe(false);
  });

  it("rejects a malformed email", () => {
    expect(leadFormSchema.safeParse({ name: "María Pérez", email: "not-an-email" }).success).toBe(false);
  });

  it.each(["budget", "amount"])("rejects negative %s", (field) => {
    expect(leadFormSchema.safeParse({ name: "María Pérez", [field]: "-1" }).success).toBe(false);
  });

  it("keeps the DOP/USD currency choice and normalizes name/email", () => {
    const result = leadFormSchema.safeParse({
      name: "  María Pérez ",
      email: " SALES@Example.COM ",
      budget: "1200000",
      budget_currency: "DOP",
      amount: "10000",
      amount_currency: "USD"
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        name: "María Pérez",
        email: "sales@example.com",
        budget: 1200000,
        budget_currency: "DOP",
        amount: 10000,
        amount_currency: "USD"
      });
    }
  });
});

describe("leadNoteSchema", () => {
  it("trims notes and rejects empty or oversized text", () => {
    expect(leadNoteSchema.safeParse("  Llamar mañana  ").data).toBe("Llamar mañana");
    expect(leadNoteSchema.safeParse("   ").success).toBe(false);
    expect(leadNoteSchema.safeParse("x".repeat(2001)).success).toBe(false);
  });
});

describe("lead contact helpers", () => {
  it("normalizes punctuation in phone numbers and email casing/spacing", () => {
    expect(normalizeLeadContact("+1 (809) 555-0123", " Sales@Example.COM ")).toEqual({
      phone: "18095550123",
      email: "sales@example.com"
    });
  });

  it("finds matches by either normalized contact and excludes the edited lead", () => {
    const matches = findDuplicateLeadContacts([
      { id: "1", name: "Existing by phone", phone_normalized: "18095550123", email_normalized: null },
      { id: "2", name: "Existing by email", phone_normalized: null, email_normalized: "sales@example.com" },
      { id: "4", name: "Existing by both", phone_normalized: "18095550123", email_normalized: "sales@example.com" },
      { id: "4", name: "Existing by both", phone_normalized: "18095550123", email_normalized: "sales@example.com" },
      { id: "3", name: "Current lead", phone_normalized: "18095550123", email_normalized: "sales@example.com" }
    ], { phone: "18095550123", email: "sales@example.com" }, "3");

    expect(matches.map(({ id }) => id)).toEqual(["1", "2", "4"]);
  });

  it("only allows active CRM users from the same dealer as assignee", () => {
    const seller = { dealer_id: "dealer-a", role: "sales", is_active: true };
    expect(isLeadAssignee(seller, "dealer-a")).toBe(true);
    expect(isLeadAssignee({ ...seller, is_active: false }, "dealer-a")).toBe(false);
    expect(isLeadAssignee({ ...seller, dealer_id: "dealer-b" }, "dealer-a")).toBe(false);
    expect(isLeadAssignee({ ...seller, role: "finance" }, "dealer-a")).toBe(false);
  });
});
