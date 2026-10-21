import "server-only";

import nodemailer from "nodemailer";
import { logEvent } from "@/lib/logger";
import { smtpConfigFromEnv } from "@/lib/smtp-config";

export async function sendMail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ sent: boolean; error?: string }> {
  const config = smtpConfigFromEnv();
  try {
    const transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user && config.pass ? { user: config.user, pass: config.pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
    await transport.sendMail({ from: config.from, to: params.to, subject: params.subject, html: params.html });
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    logEvent("error", "notification_email_failed", { message, host: config.host, port: config.port });
    return { sent: false, error: message };
  }
}
