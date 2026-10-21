import { describe, expect, it } from "vitest";
import { renderNotificationDigest } from "@/lib/notification-email";

describe("renderNotificationDigest", () => {
  it("escapes user content and builds absolute links per app", () => {
    const email = renderNotificationDigest({
      dealerName: "Autos <A&B>",
      items: [
        { type: "invoice_issued", title: "<script>alert(1)</script>", body: "Cliente & Cía", link: "/invoices/1", app: "erp" },
        { type: "lead_new", title: "Lead nuevo", body: null, link: "/leads", app: "crm" }
      ],
      erpUrl: "https://erp.autiva.test/",
      crmUrl: "https://crm.autiva.test"
    });

    expect(email.subject).toContain("2 novedad");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("https://erp.autiva.test/invoices/1");
    expect(email.html).toContain("https://crm.autiva.test/leads");
    expect(email.html).toContain("Autos &lt;A&amp;B&gt;");
  });
});
