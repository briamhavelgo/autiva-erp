import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseMiddlewareClient } from "@autiva/database/supabase-middleware";

export interface AuthMiddlewareOptions {
  /** Rutas accesibles sin sesión (p. ej. /login, /setup, /suspended). */
  publicPaths?: string[];
  dealerOptionalPaths?: string[];
  /** Rutas protegidas solo para superadmin (p. ej. /admin). */
  superadminPaths?: string[];
  /** URL absoluta del login compartido (landing). Sin sesión -> redirect aquí. */
  loginUrl?: string;
  /** Planes con acceso a la app. Si el dealer no califica -> planRedirectUrl. */
  requirePlan?: string[];
  /** URL absoluta a donde redirigir si el plan no califica (p. ej. ERP). */
  planRedirectUrl?: string;
}

const STATIC_PREFIXES = ["/_next", "/_static", "/favicon.ico", "/images", "/icons", "/fonts"];

/**
 * Middleware de sesión SSR cross-subdomain + validación de dealer.active.
 * - Usuario sin sesión fuera de rutas públicas -> /login
 * - Perfil sin dealer fuera de /setup -> /setup
 * - Dealer suspendido o perfil inactivo -> /suspended
 * - Rutas superadmin sin rol -> /unauthorized
 * Expone headers x-dealer-id / x-role para el servidor.
 */
export function createAuthMiddleware(options: AuthMiddlewareOptions = {}) {
  const publicPaths = options.publicPaths ?? [];
  const dealerOptionalPaths = options.dealerOptionalPaths ?? [];
  const superadminPaths = options.superadminPaths ?? [];

  return async function authMiddleware(req: NextRequest) {
    const { pathname } = req.nextUrl;

    if (STATIC_PREFIXES.some((p) => pathname.startsWith(p))) {
      return NextResponse.next();
    }
    if (pathname === "/auth" || pathname.startsWith("/auth/")) {
      return NextResponse.next();
    }

    const res = NextResponse.next();
    const supabase = createSupabaseMiddlewareClient(req, res);

    const {
      data: { user }
    } = await supabase.auth.getUser();

    const isPublic = publicPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));
    const isDealerOptional = dealerOptionalPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));

    if (!user) {
      if (isPublic) return res;
      if (options.loginUrl) return NextResponse.redirect(options.loginUrl);
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }

    // Superadmin panel (landing): el usuario debe ser superadmin (claim JWT).
    if (superadminPaths.some((p) => pathname.startsWith(p))) {
      const { data: admin } = await supabase.rpc("is_superadmin");
      if (!admin) {
        const url = req.nextUrl.clone();
        url.pathname = "/unauthorized";
        return NextResponse.redirect(url);
      }
      res.headers.set("x-superadmin", "1");
      return res;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("dealer_id, role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    // Sin dealer aún -> onboarding (solo en rutas protegidas).
    if (profile && !profile.dealer_id && !isPublic && !isDealerOptional && pathname !== "/setup" && !pathname.startsWith("/setup")) {
      const url = req.nextUrl.clone();
      url.pathname = "/setup";
      return NextResponse.redirect(url);
    }

    if (profile?.dealer_id) {
      const { data: dealer } = await supabase
        .from("dealers")
        .select("status, plan")
        .eq("id", profile.dealer_id)
        .maybeSingle();

      if (dealer?.status === "suspended" || profile.is_active === false) {
        const url = req.nextUrl.clone();
        url.pathname = "/suspended";
        return NextResponse.redirect(url);
      }

      if (options.requirePlan?.length && !options.requirePlan.includes(dealer?.plan ?? "")) {
        return NextResponse.redirect(options.planRedirectUrl ?? "/");
      }
    }

    res.headers.set("x-dealer-id", profile?.dealer_id ?? "");
    res.headers.set("x-role", profile?.role ?? "viewer");
    return res;
  };
}
