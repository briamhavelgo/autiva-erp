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
    "/auth/callback",
    "/accept-invite",
  ],
  superadminPaths: ["/admin"],
});

export const config = {
  matcher: [
    /*
     * Coincide con todas las rutas excepto:
     * 1. /api (rutas de API si no requieren middleware)
     * 2. /_next/static (archivos estáticos de Next.js)
     * 3. /_next/image (optimización de imágenes de Next.js)
     * 4. favicon.ico y archivos con extensiones estáticas (svg, png, jpg, webp, woff, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2)$).*)",
  ],
};