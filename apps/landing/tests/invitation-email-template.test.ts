import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const templates = new URL("../../../supabase/templates/", import.meta.url);

describe("Supabase email templates deliver credentials to the SSR callback", () => {
  it.each([
    ["invite.html", "invite"],
    ["magic-link.html", "magiclink"]
  ])("%s sends a token hash and verification type to RedirectTo", (file, type) => {
    const template = readFileSync(new URL(file, templates), "utf8");

    expect(template).toContain(
      `href="{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=${type}"`
    );
    expect(template).not.toContain("{{ .ConfirmationURL }}");
  });

  it("keeps the app invitation destination inside RedirectTo", () => {
    const callback = new URL("https://landing.example/auth/callback");
    callback.searchParams.set(
      "next",
      "/accept-invite?token=app-invitation-token"
    );
    const clicked = new URL(
      `${callback.toString()}&token_hash=auth-token-hash&type=invite`
    );

    expect(clicked.origin).toBe("https://landing.example");
    expect(clicked.pathname).toBe("/auth/callback");
    expect(clicked.searchParams.get("next")).toBe(
      "/accept-invite?token=app-invitation-token"
    );
    expect(clicked.searchParams.get("token_hash")).toBe("auth-token-hash");
    expect(clicked.searchParams.get("type")).toBe("invite");
  });
});
