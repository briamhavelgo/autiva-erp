import { createAuthMiddleware } from "@eltanque/auth/middleware";

export default createAuthMiddleware({
  publicPaths: ["/login", "/unauthorized", "/", "/features", "/pricing", "/contacto"],
  superadminPaths: ["/admin"]
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
