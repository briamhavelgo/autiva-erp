import { createAuthMiddleware } from "@autiva/auth/middleware";

export default createAuthMiddleware({
  publicPaths: ["/login", "/unauthorized", "/", "/features", "/pricing", "/contacto", "/profile/reset-password", "/auth/callback"],
  superadminPaths: ["/admin"]
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
