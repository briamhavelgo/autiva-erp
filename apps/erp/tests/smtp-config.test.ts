import { describe, expect, it } from "vitest";
import { smtpConfigFromEnv } from "@/lib/smtp-config";

describe("smtpConfigFromEnv", () => {
  it("defaults to the local Supabase Mailpit SMTP", () => {
    expect(smtpConfigFromEnv({})).toMatchObject({
      host: "127.0.0.1",
      port: 54325,
      secure: false,
      from: "Autiva <notificaciones@autiva.local>"
    });
  });

  it("supports a TLS provider with credentials", () => {
    expect(
      smtpConfigFromEnv({
        SMTP_HOST: "smtp.resend.com",
        SMTP_PORT: "465",
        SMTP_USER: "resend",
        SMTP_PASS: "re_123",
        SMTP_FROM: "Autiva <no-reply@autiva.do>"
      })
    ).toMatchObject({
      host: "smtp.resend.com",
      port: 465,
      secure: true,
      user: "resend",
      pass: "re_123",
      from: "Autiva <no-reply@autiva.do>"
    });
  });

  it("uses STARTTLS on 587 and honors SMTP_SECURE", () => {
    expect(smtpConfigFromEnv({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587" }).secure).toBe(false);
    expect(smtpConfigFromEnv({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_SECURE: "true" }).secure).toBe(true);
  });
});
