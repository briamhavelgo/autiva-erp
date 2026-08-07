"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseDatabase } from "./database.types";
import { supabaseUrl, supabaseAnonKey } from "./env";

export function createSupabaseBrowserClient() {
  return createBrowserClient<SupabaseDatabase>(supabaseUrl(), supabaseAnonKey());
}
