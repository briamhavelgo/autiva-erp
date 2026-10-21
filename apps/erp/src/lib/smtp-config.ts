export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

/**
 * Configuración SMTP genérica: Mailpit local de Supabase (default), Resend,
 * Gmail o cualquier proveedor. Todo se controla por variables de entorno.
 */
export function smtpConfigFromEnv(env: Record<string, string | undefined> = process.env): SmtpConfig {
  const host = env.SMTP_HOST?.trim() || "127.0.0.1";
  const isLocal = host === "127.0.0.1" || host === "localhost";
  const port = Number(env.SMTP_PORT) || (isLocal ? 54325 : 587);
  const secureValue = env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureValue ? secureValue === "true" || secureValue === "1" : port === 465;

  return {
    host,
    port,
    secure,
    user: env.SMTP_USER?.trim() || undefined,
    pass: env.SMTP_PASS || undefined,
    from: env.SMTP_FROM?.trim() || "Autiva <notificaciones@autiva.local>"
  };
}
