import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { createSupabaseServerClient } from "@autiva/database";
import { GET } from "@/app/auth/callback/route";

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: vi.fn()
}));

const auth = {
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  auth.verifyOtp.mockResolvedValue({ error: null });
  vi.mocked(createSupabaseServerClient).mockResolvedValue({ auth } as never);
});

function callbackRequest(query: string): NextRequest {
  return new Request(`http://localhost:3000/auth/callback?${query}`) as NextRequest;
}

describe("auth callback redirect destination", () => {
  it("keeps a valid internal path and query after PKCE code exchange", async () => {
    const response = await GET(callbackRequest(
      `code=verified-code&next=${encodeURIComponent("/profile?tab=security&lang=es")}`
    ));

    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("verified-code");
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/profile?tab=security&lang=es"
    );
  });

  it("falls back to the profile after code exchange for a non-internal destination", async () => {
    const response = await GET(callbackRequest(
      `code=verified-code&next=${encodeURIComponent("https://elsewhere.example/path")}`
    ));

    expect(response.headers.get("location")).toBe("http://localhost:3000/profile");
  });

  it.each([
    ["backslash", "/\\profile"],
    ["control character", "/profile\u0007"]
  ])("falls back to profile when a code callback has a %s destination", async (_label, next) => {
    const response = await GET(callbackRequest(
      `code=verified-code&next=${encodeURIComponent(next)}`
    ));

    expect(response.headers.get("location")).toBe("http://localhost:3000/profile");
  });

  it("keeps a valid internal invitation path and query after token-hash verification", async () => {
    const response = await GET(callbackRequest(
      `token_hash=verified-token&type=invite&next=${encodeURIComponent("/accept-invite?token=app-token&source=email")}`
    ));

    expect(auth.verifyOtp).toHaveBeenCalledWith({
      type: "invite",
      token_hash: "verified-token"
    });
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/accept-invite?token=app-token&source=email"
    );
  });

  it("verifies existing-account invitation magic links through the same SSR callback", async () => {
    const response = await GET(callbackRequest(
      `token_hash=verified-token&type=magiclink&next=${encodeURIComponent("/accept-invite?token=app-token")}`
    ));

    expect(auth.verifyOtp).toHaveBeenCalledWith({
      type: "magiclink",
      token_hash: "verified-token"
    });
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/accept-invite?token=app-token"
    );
  });

  it("falls back to the profile after token-hash verification for a non-internal destination", async () => {
    const response = await GET(callbackRequest(
      `token_hash=verified-token&type=invite&next=${encodeURIComponent("//elsewhere.example/path")}`
    ));

    expect(response.headers.get("location")).toBe("http://localhost:3000/profile");
  });

  it("uses the profile as the destination when next is absent", async () => {
    const response = await GET(callbackRequest("code=verified-code"));

    expect(response.headers.get("location")).toBe("http://localhost:3000/profile");
  });

  it("returns to a valid manual invitation when no Supabase credential is present", async () => {
    const response = await GET(callbackRequest(
      `next=${encodeURIComponent("/accept-invite?token=app-token")}`
    ));

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/accept-invite?token=app-token"
    );
  });

  it("keeps expired recovery behavior when a credential is absent and there is no invitation", async () => {
    const response = await GET(callbackRequest(
      `next=${encodeURIComponent("/profile/reset-password")}`
    ));

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/profile/reset-password?error=expired"
    );
  });
});
