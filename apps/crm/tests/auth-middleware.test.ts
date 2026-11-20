import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  profile: null as { dealer_id: string; role: string; is_active: boolean } | null,
  dealer: null as { status: string; plan: string } | null
}));

vi.mock("@autiva/database/supabase-middleware", () => ({
  createSupabaseMiddlewareClient: () => ({
    auth: { getUser: async () => ({ data: { user: mocks.user } }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === "profiles" ? mocks.profile : mocks.dealer })
        })
      })
    })
  })
}));

import { createAuthMiddleware } from "@autiva/auth/middleware";
import { canAccessCRM } from "@/lib/permissions";

describe("CRM auth middleware", () => {
  beforeEach(() => {
    mocks.user = null;
    mocks.profile = null;
    mocks.dealer = null;
  });

  it("redirige a login cuando no hay sesión", async () => {
    const middleware = createAuthMiddleware({ requirePlan: ["pro"], planRedirectUrl: "/upgrade" });
    const response = await middleware(new NextRequest("https://crm.example.com/leads"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://crm.example.com/login?next=%2Fleads");
  });

  it("no filtra roles en el middleware: la config real de CRM no pasa canAccess", async () => {
    mocks.user = { id: "user-1" };
    mocks.profile = { dealer_id: "dealer-1", role: "finance", is_active: true };
    mocks.dealer = { status: "active", plan: "pro" };
    const middleware = createAuthMiddleware({
      publicPaths: ["/login", "/setup", "/suspended"],
      requirePlan: ["pro"],
      planRedirectUrl: "https://erp.example.com"
    });
    const response = await middleware(new NextRequest("https://crm.example.com/leads"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    // El rol queda fuera del CRM por layout/actions/RLS, no por el middleware.
    expect(canAccessCRM("finance", "pro")).toBe(false);
  });

  it("redirige a upgrade si el dealer CRM no tiene plan pro", async () => {
    mocks.user = { id: "user-1" };
    mocks.profile = { dealer_id: "dealer-1", role: "sales", is_active: true };
    mocks.dealer = { status: "active", plan: "starter" };
    const middleware = createAuthMiddleware({
      publicPaths: ["/login", "/setup", "/suspended"],
      requirePlan: ["pro"],
      planRedirectUrl: "https://autiva.example.com/upgrade"
    });
    const response = await middleware(new NextRequest("https://crm.example.com/leads"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://autiva.example.com/upgrade");
    expect(canAccessCRM("sales", "starter")).toBe(false);
  });
});
