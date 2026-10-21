import { NextResponse, type NextRequest } from "next/server";
import { createAuthMiddleware } from "@autiva/auth/middleware";

const authMiddleware = createAuthMiddleware({
  publicPaths: ["/login", "/setup", "/suspended", "/unauthorized", "/auth"],
});

const DGII_606_DOWNLOAD_PATH = /^\/api\/ncf\/(?:606\/(?:source|reports|retentions)|607\/reports|608\/reports|609\/reports)\/[^/]+$/;
const CRON_NOTIFICATIONS_PATH = "/api/cron/notifications";
const PWA_PUBLIC_PATHS = new Set(["/sw.js", "/manifest.webmanifest", "/offline"]);

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === CRON_NOTIFICATIONS_PATH) return NextResponse.next();
  if (PWA_PUBLIC_PATHS.has(pathname)) return NextResponse.next();
  if (DGII_606_DOWNLOAD_PATH.test(pathname)) return NextResponse.next();
  return authMiddleware(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};
