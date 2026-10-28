import type { CookieOptions } from "@supabase/ssr";

/** Cookies de sesión fuera del alcance de JavaScript; Secure solo donde hay HTTPS. */
export function authCookieOptions(): CookieOptions {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production"
  };
}
