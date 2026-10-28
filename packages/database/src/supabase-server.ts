import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseDatabase } from "./database.types";
import { supabaseUrl, supabaseAnonKey } from "./env";
import { authCookieOptions } from "./cookie-options";

export { supabaseUrl, supabaseAnonKey } from "./env";

const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN;

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient<SupabaseDatabase>(supabaseUrl(), supabaseAnonKey(), {
    cookieOptions: {
      ...authCookieOptions(),
      ...(COOKIE_DOMAIN ? { domain: COOKIE_DOMAIN } : {})
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, COOKIE_DOMAIN ? { ...options, domain: COOKIE_DOMAIN } : options)
          );
        } catch {
          // Server Component fuera de contexto de request: ignorar.
        }
      }
    }
  });
}
