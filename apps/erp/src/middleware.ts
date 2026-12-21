import { NextResponse, type NextRequest } from "next/server";
import { createAuthMiddleware } from "@autiva/auth/middleware";
import { canAccessPathForUser, type PermissionRpcClient } from "@/lib/module-access-path";

const authMiddleware = createAuthMiddleware({
  publicPaths: ["/login", "/suspended", "/unauthorized", "/auth"],
  canAccess: (role, pathname, { supabase }) => canAccessPathForUser(role, pathname, supabase as unknown as PermissionRpcClient),
  accessDeniedPath: "/unauthorized",
});

const DGII_606_DOWNLOAD_PATH = /^\/api\/ncf\/(?:606\/(?:source|reports|retentions)|607\/reports|608\/reports|609\/reports)\/[^/]+$/;
const CRON_NOTIFICATIONS_PATH = "/api/cron/notifications";

export default function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === CRON_NOTIFICATIONS_PATH) return NextResponse.next();
  if (DGII_606_DOWNLOAD_PATH.test(request.nextUrl.pathname)) return NextResponse.next();
  return authMiddleware(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};
