"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseDatabase } from "./database.types";
import { supabaseAnonKey, supabaseUrl } from "./env";

let client: SupabaseClient<SupabaseDatabase> | undefined;

export function createSupabaseBrowserClient() {
  return client ??= createClient<SupabaseDatabase>(supabaseUrl(), supabaseAnonKey());
}
