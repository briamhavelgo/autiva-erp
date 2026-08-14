import { createSupabaseServerClient } from "@autiva/database";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");
  const next = requestUrl.searchParams.get("next") ?? "/profile";
  const errorParam = requestUrl.searchParams.get("error");
  const errorDescription = requestUrl.searchParams.get("error_description");

  const origin = requestUrl.origin;

  if (errorParam) {
    console.error("Auth callback error from Supabase:", errorParam, errorDescription);
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorDescription || errorParam)}`);
  }

  const supabase = await createSupabaseServerClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    console.error("Error exchanging code for session:", error.message);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as "recovery" | "signup" | "invite" | "magiclink" | "email_change",
      token_hash: tokenHash
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    console.error("Error verifying OTP token hash:", error.message);
  }

  // Si no hay código o falló, redirigir con mensaje claro
  return NextResponse.redirect(`${origin}/profile/reset-password?error=expired`);
}
