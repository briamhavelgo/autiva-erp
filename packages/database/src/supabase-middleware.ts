import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import type { SupabaseDatabase } from "./database.types";
import { supabaseUrl, supabaseAnonKey } from "./env";

export const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN;

export function createSupabaseMiddlewareClient(req: NextRequest, res: NextResponse) {
  return createServerClient<SupabaseDatabase>(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          // Dominio wildcard (.eltanque.io) compartido entre landing/crm/erp.
          res.cookies.set(name, value, COOKIE_DOMAIN ? { ...options, domain: COOKIE_DOMAIN } : options);
        });
      }
    }
  });
}
