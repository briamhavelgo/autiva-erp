import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseMiddlewareClient } from "@autiva/database/supabase-middleware";

/** Lo que el middleware pone a disposición de un guard asíncrono (p. ej. para consultar permisos por usuario). */
export interface AuthMiddlewareContext {
  supabase: ReturnType<typeof createSupabaseMiddlewareClient>;
}

export interface AuthMiddlewareOptions {
  /** Rutas accesibles sin sesión (p. ej. /login, /setup, /suspended). */
  publicPaths?: string[];
  dealerOptionalPaths?: string[];
  /** Rutas protegidas solo para superadmin (p. ej. /admin). */
  superadminPaths?: string[];
  /** Planes con acceso a la app. Si el dealer no califica -> planRedirectUrl. */
  requirePlan?: string[];
  /** URL absoluta a donde redirigir si el plan no califica (p. ej. ERP). */
  planRedirectUrl?: string;
  /** Guard de rol por ruta. Se evalúa antes de renderizar; false -> accessDeniedPath. */
  canAccess?: (role: string, pathname: string, context: AuthMiddlewareContext) => boolean | Promise<boolean>;
  accessDeniedPath?: string;
}

const STATIC_PREFIXES = ["/_next", "/_static", "/favicon.ico", "/images", "/icons", "/fonts"];

function buildCsp(nonce: string) {
  const isDev = process.env.NODE_ENV !== "production";
  const connectSrc = isDev
    ? "connect-src 'self' https://*.supabase.co wss://*.supabase.co http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*"
    : "connect-src 'self' https://*.supabase.co wss://*.supabase.co";
  const imgSrc = isDev
    ? "img-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*"
    : "img-src 'self' data: blob: https:";

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    imgSrc,
    "font-src 'self' data:",
    connectSrc,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join("; ");
}

/**
 * Middleware de sesión SSR cross-subdomain + validación de dealer.active.
 * - Usuario sin sesión fuera de rutas públicas -> /login
 * - Perfil sin dealer fuera de /setup -> /setup
 * - Dealer suspendido o perfil inactivo -> /suspended
 * - Rutas superadmin sin rol -> /unauthorized
 * - Guard de rol por ruta (canAccess) antes de renderizar
 * Expone headers x-dealer-id / x-role para el servidor y nonce CSP.
 */
export function createAuthMiddleware(options: AuthMiddlewareOptions = {}) {
  const publicPaths = options.publicPaths ?? [];
  const dealerOptionalPaths = options.dealerOptionalPaths ?? [];
  const superadminPaths = options.superadminPaths ?? [];
  const accessDeniedPath = options.accessDeniedPath ?? "/";

  return async function authMiddleware(req: NextRequest) {
    const { pathname } = req.nextUrl;

    if (STATIC_PREFIXES.some((p) => pathname.startsWith(p))) {
      return NextResponse.next();
    }
    if (pathname === "/auth" || pathname.startsWith("/auth/")) {
      return NextResponse.next();
    }

    const nonce = btoa(crypto.randomUUID());
    const csp = buildCsp(nonce);
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", csp);

    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    const supabase = createSupabaseMiddlewareClient(req, res);

    const {
      data: { user }
    } = await supabase.auth.getUser();

    const isPublic = publicPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));
    const isDealerOptional = dealerOptionalPaths.some((p) => pathname === p || pathname.startsWith(p + "/"));

    if (!user) {
      if (isPublic) return res;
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

    if (!isPublic && !isDealerOptional && profile?.role && options.canAccess && !(await options.canAccess(profile.role, pathname, { supabase }))) {
      const url = req.nextUrl.clone();
      url.pathname = accessDeniedPath;
      url.search = "";
      return NextResponse.redirect(url);
    }

    res.headers.set("x-dealer-id", profile?.dealer_id ?? "");
    res.headers.set("x-role", profile?.role ?? "viewer");
    return res;
  };
}
