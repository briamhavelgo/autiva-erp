import { createAuthMiddleware } from "@autiva/auth/middleware";

export default createAuthMiddleware({
  publicPaths: ["/setup", "/suspended"],
  loginUrl: `${process.env.NEXT_PUBLIC_LANDING_URL ?? ""}/login`,
  requirePlan: ["pro"],
  planRedirectUrl: process.env.NEXT_PUBLIC_ERP_URL ?? "/",
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};