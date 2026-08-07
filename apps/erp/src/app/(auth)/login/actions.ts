"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";

export async function logoutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect(`${process.env.NEXT_PUBLIC_LANDING_URL ?? ""}/login`);
}
