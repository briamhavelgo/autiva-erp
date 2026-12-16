import { describe, expect, it, vi } from "vitest";
import { sendOfficerDigest } from "@/lib/officer-digest";
import { canReceiveNotifications } from "@/lib/compliance-officer-data";

const DEALER = { id: "d1", name: "Autos del Sur" };
const OFFICER = "off-1";
const NOW = new Date("2026-12-16T12:00:00Z");

interface Setup {
  officerId?: string | null;
  profile?: { role: string; is_active: boolean } | null;
  email?: string | null;
  pending?: { id: string; type: string; title: string; body: string | null; link: string | null; app: string; created_at: string }[];
}

/** Cliente de servicio de mentira que registra lo que se consulta y se actualiza. */
function fakeAdmin(setup: Setup) {
  const calls = { filters: [] as [string, unknown][], updated: null as { values: unknown; ids: unknown } | null };
  const result = (data: unknown) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "gte", "order", "limit", "in"]) {
      chain[method] = (...args: unknown[]) => {
        calls.filters.push([method, args]);
        return chain;
      };
    }
    chain.maybeSingle = async () => ({ data, error: null });
    chain.then = (resolve: (value: unknown) => void) => resolve({ data, error: null });
    return chain;
  };
  const admin = {
    from(table: string) {
      if (table === "dealer_compliance_settings") return result(setup.officerId === undefined ? { officer_profile_id: OFFICER } : { officer_profile_id: setup.officerId });
      if (table === "profiles") return result(setup.profile === undefined ? { role: "manager", is_active: true } : setup.profile);
      if (table === "notifications") {
        const base = result(setup.pending ?? []);
        return {
          ...base,
          update(values: unknown) {
            return { in: async (_column: string, ids: unknown) => { calls.updated = { values, ids }; return { error: null }; } };
          }
        };
      }
      throw new Error(`tabla inesperada: ${table}`);
    },
    auth: { admin: { getUserById: async () => ({ data: { user: setup.email === null ? null : { email: setup.email ?? "oficial@ejemplo.test" } }, error: null }) } }
  };
  return { admin: admin as unknown as Parameters<typeof sendOfficerDigest>[0], calls };
}

const PENDING = [
  { id: "n1", type: "cash_report_due", title: "Efectivo desde US$15,000.00: orden OV-1", body: "Detalle", link: "/sales/1", app: "erp", created_at: "2026-12-15T10:00:00Z" },
  { id: "n2", type: "dda_cash_nonresident", title: "Cliente no residente", body: null, link: null, app: "erp", created_at: "2026-12-16T10:00:00Z" }
];

describe("resumen por correo del oficial de cumplimiento", () => {
  it("envía los avisos de cumplimiento pendientes y los marca como enviados", async () => {
    const { admin, calls } = fakeAdmin({ pending: PENDING });
    const sendMail = vi.fn(async () => ({ sent: true }));
    const sent = await sendOfficerDigest(admin, DEALER, "owner-1", { sendMail, erpUrl: "https://erp.test", crmUrl: "https://crm.test", now: NOW });
    expect(sent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = (sendMail.mock.calls as unknown as [{ to: string; subject: string; html: string }][])[0]![0];
    expect(mail.to).toBe("oficial@ejemplo.test");
    expect(mail.subject).toContain("2 novedad(es)");
    expect(mail.html).toContain("https://erp.test/sales/1");
    expect(mail.html).toContain("oficial designado");
    expect(mail.html).not.toContain("para el owner");
    expect(calls.updated).toEqual({ values: { officer_email_sent_at: NOW.toISOString() }, ids: ["n1", "n2"] });
  });

  it("solo busca avisos de cumplimiento sin enviar al oficial y de los últimos 30 días", async () => {
    const { admin, calls } = fakeAdmin({ pending: PENDING });
    await sendOfficerDigest(admin, DEALER, "owner-1", { sendMail: async () => ({ sent: true }), erpUrl: "e", crmUrl: "c", now: NOW });
    expect(calls.filters).toContainEqual(["eq", ["audience", "compliance"]]);
    expect(calls.filters).toContainEqual(["is", ["officer_email_sent_at", null]]);
    expect(calls.filters).toContainEqual(["gte", ["created_at", "2026-11-16T12:00:00.000Z"]]);
  });

  it("no envía si no hay oficial designado", async () => {
    const { admin } = fakeAdmin({ officerId: null, pending: PENDING });
    const sendMail = vi.fn(async () => ({ sent: true }));
    expect(await sendOfficerDigest(admin, DEALER, "owner-1", { sendMail, erpUrl: "e", crmUrl: "c", now: NOW })).toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("no envía aparte si el oficial es el dueño: ya recibe todo en su resumen", async () => {
    const { admin } = fakeAdmin({ officerId: "owner-1", pending: PENDING });
    const sendMail = vi.fn(async () => ({ sent: true }));
    expect(await sendOfficerDigest(admin, DEALER, "owner-1", { sendMail, erpUrl: "e", crmUrl: "c", now: NOW })).toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("no envía a un oficial desactivado ni sin correo, ni si no hay avisos", async () => {
    const sendMail = vi.fn(async () => ({ sent: true }));
    const deps = { sendMail, erpUrl: "e", crmUrl: "c", now: NOW };
    expect(await sendOfficerDigest(fakeAdmin({ profile: { role: "manager", is_active: false }, pending: PENDING }).admin, DEALER, null, deps)).toBe(false);
    expect(await sendOfficerDigest(fakeAdmin({ email: null, pending: PENDING }).admin, DEALER, null, deps)).toBe(false);
    expect(await sendOfficerDigest(fakeAdmin({ pending: [] }).admin, DEALER, null, deps)).toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("si el correo falla no marca los avisos, para reintentarlos mañana", async () => {
    const { admin, calls } = fakeAdmin({ pending: PENDING });
    const sent = await sendOfficerDigest(admin, DEALER, null, { sendMail: async () => ({ sent: false }), erpUrl: "e", crmUrl: "c", now: NOW });
    expect(sent).toBe(false);
    expect(calls.updated).toBeNull();
  });
});

describe("bandeja de avisos", () => {
  it("la tiene el dueño; el oficial solo si está designado; nadie más", async () => {
    const asOfficer = fakeAdmin({}).admin;
    expect(await canReceiveNotifications(asOfficer, "d1", "x", "owner")).toBe(true);
    expect(await canReceiveNotifications(asOfficer, "d1", OFFICER, "manager")).toBe(true);
    expect(await canReceiveNotifications(asOfficer, "d1", "otro", "manager")).toBe(false);
    expect(await canReceiveNotifications(asOfficer, "d1", OFFICER, "sales")).toBe(false);
    expect(await canReceiveNotifications(asOfficer, "d1", OFFICER, null)).toBe(false);
  });
});
