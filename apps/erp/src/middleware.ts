import { createAuthMiddleware } from "@eltanque/auth/middleware";

export default createAuthMiddleware({
  publicPaths: ["/login", "/setup", "/suspended", "/unauthorized", "/auth"]
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
