import { createSupabaseServerClient } from "@autiva/database";
import { NextResponse, type NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL(`${process.env.NEXT_PUBLIC_LANDING_URL ?? req.nextUrl.origin}/login`));
}
