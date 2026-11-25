import { createSupabaseServerClient } from "@autiva/database";
import { NextResponse, type NextRequest } from "next/server";

const INVALID_DESTINATION_CHARS = /[\\\u0000-\u001f\u007f-\u009f]/;
const ENCODED_INVALID_DESTINATION_CHARS = /%(?:5c|0[0-9a-f]|1[0-9a-f]|7f|8[0-9a-f]|9[0-9a-f])/i;

function getSafeRedirectUrl(origin: string, destination: string | null): URL {
  const fallback = new URL("/profile", origin);
  if (
    !destination?.startsWith("/") ||
    destination.startsWith("//") ||
    INVALID_DESTINATION_CHARS.test(destination) ||
    ENCODED_INVALID_DESTINATION_CHARS.test(destination)
  ) {
    return fallback;
  }

  try {
    const target = new URL(destination, origin);
    return target.origin === origin ? target : fallback;
  } catch {
    return fallback;
  }
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");
  const safeNext = getSafeRedirectUrl(requestUrl.origin, requestUrl.searchParams.get("next"));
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
      return NextResponse.redirect(safeNext);
    }
    console.error("Error exchanging code for session:", error.message);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as "recovery" | "signup" | "invite" | "magiclink" | "email_change",
      token_hash: tokenHash
    });
    if (!error) {
      return NextResponse.redirect(safeNext);
    }
    console.error("Error verifying OTP token hash:", error.message);
  }

  if (
    !code &&
    !tokenHash &&
    safeNext.pathname === "/accept-invite" &&
    safeNext.searchParams.has("token")
  ) {
    return NextResponse.redirect(safeNext);
  }

  // Si no hay código o falló, redirigir con mensaje claro
  return NextResponse.redirect(`${origin}/profile/reset-password?error=expired`);
}
