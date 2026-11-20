import { describe, expect, it } from "vitest";
import {
  buildCrmAgreementDueAlerts,
  buildCrmAgreementOverdueAlerts,
  buildCrmDeliveryFollowupAlerts,
  buildCrmPostSaleFollowupAlerts,
  crmDeliveryQueryCutoff
} from "@/lib/crm-reminders";
import { santoDomingoDate } from "@/lib/time-alerts";

describe("CRM reminder builders", () => {
  const today = "2026-11-20";

  it("builds a due-tomorrow reminder with the responsible person in its title", () => {
    const alerts = buildCrmAgreementDueAlerts([
      { id: "agreement-1", dealer_id: "dealer-1", status: "pending", committed_date: "2026-11-21", responsible: "Ana" }
    ], "dealer-1", today);

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "crm-agreement-due",
      title: expect.stringContaining("Ana"),
      dedupe_key: "crm-agreement-due:agreement-1:2026-11-20",
      app: "crm"
    });
  });

  it("builds one overdue agreement reminder", () => {
    expect(buildCrmAgreementOverdueAlerts([
      { id: "agreement-1", dealer_id: "dealer-1", status: "pending", committed_date: "2026-11-19", responsible: "Ana" }
    ], "dealer-1", today)).toHaveLength(1);
  });

  it("excludes fulfilled and cancelled agreements", () => {
    const agreements = ["fulfilled", "cancelled"].map((status) => ({
      id: status,
      dealer_id: "dealer-1",
      status,
      committed_date: "2026-11-19",
      responsible: "Ana"
    }));

    expect(buildCrmAgreementDueAlerts(agreements, "dealer-1", today)).toEqual([]);
    expect(buildCrmAgreementOverdueAlerts(agreements, "dealer-1", today)).toEqual([]);
  });

  it("keeps delivery and post-sale reminders to pending records on their due dates", () => {
    expect(buildCrmDeliveryFollowupAlerts([
      { id: "delivery-1", dealer_id: "dealer-1", lead_id: "lead-1", followup_type: "delivery", status: "pending", scheduled_at: "2026-11-21T14:00:00Z", responsible: "Luis" }
    ], "dealer-1", today)).toHaveLength(1);
    expect(buildCrmPostSaleFollowupAlerts([
      { id: "post-sale-1", dealer_id: "dealer-1", status: "pending", due_date: "2026-11-20", responsible: "Luis" }
    ], "dealer-1", today)).toHaveLength(1);
  });

  it("keeps each item's dedupe key stable for retries on the same date", () => {
    const item = [
      { id: "agreement-1", dealer_id: "dealer-1", status: "pending", committed_date: "2026-11-19", responsible: "Ana" }
    ];
    const first = buildCrmAgreementOverdueAlerts(item, "dealer-1", today);
    const retry = buildCrmAgreementOverdueAlerts(item, "dealer-1", today);

    expect(retry[0]?.dedupe_key).toBe(first[0]?.dedupe_key);
  });

  it("does not create reminders for another dealer's records", () => {
    const agreements = [
      { id: "agreement-1", dealer_id: "dealer-1", status: "pending", committed_date: "2026-11-19", responsible: "Ana" },
      { id: "agreement-2", dealer_id: "dealer-2", status: "pending", committed_date: "2026-11-19", responsible: "Luis" }
    ];

    expect(buildCrmAgreementOverdueAlerts(agreements, "dealer-1", today).map((alert) => alert.dedupe_key))
      .toEqual(["crm-agreement-overdue:agreement-1:2026-11-20"]);
  });

  it("uses the Santo Domingo date for delivery reminders and skips today's not-yet-due delivery", () => {
    const alerts = buildCrmDeliveryFollowupAlerts([
      { id: "tomorrow", dealer_id: "dealer-1", lead_id: "lead-1", followup_type: "delivery", status: "pending", scheduled_at: "2026-11-22T03:30:00Z", responsible: "Luis" },
      { id: "today", dealer_id: "dealer-1", lead_id: "lead-1", followup_type: "delivery", status: "pending", scheduled_at: "2026-11-20T15:00:00Z", responsible: "Luis" }
    ], "dealer-1", today);

    expect(alerts.map((alert) => alert.dedupe_key)).toEqual(["crm-delivery-followup:tomorrow:2026-11-20"]);
  });

  it("sets the delivery query cutoff after the full Santo Domingo day", () => {
    const cutoff = crmDeliveryQueryCutoff(today);
    const scheduledAt = new Date("2026-11-22T01:00:00.000Z");

    expect(cutoff).toBe("2026-11-22T04:00:00.000Z");
    expect(santoDomingoDate(scheduledAt)).toBe("2026-11-21");
    expect(scheduledAt.toISOString() < cutoff).toBe(true);
  });
});
