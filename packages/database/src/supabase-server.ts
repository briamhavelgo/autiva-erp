import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseDatabase } from "./database.types";
import { supabaseUrl, supabaseAnonKey } from "./env";

export { supabaseUrl, supabaseAnonKey } from "./env";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient<SupabaseDatabase>(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component fuera de contexto de request: ignorar.
        }
      }
    }
  });
}
