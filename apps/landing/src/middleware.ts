import { createAuthMiddleware } from "@autiva/auth/middleware";

export default createAuthMiddleware({
  publicPaths: [
    "/",
    "/login",
    "/unauthorized",
    "/features",
    "/pricing",
    "/contacto",
    "/profile/reset-password",
    "/forgot-password",
    "/auth/callback",
    "/accept-invite",
  ],
  dealerOptionalPaths: ["/profile"],
  superadminPaths: ["/admin"],
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};
