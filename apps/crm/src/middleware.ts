import { createAuthMiddleware } from "@autiva/auth/middleware";

export default createAuthMiddleware({
  publicPaths: ["/login", "/setup", "/suspended"]
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
