export interface DigestItem {
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  app: string;
}

export interface DigestEmail {
  subject: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function baseUrl(app: string, erpUrl: string, crmUrl: string): string {
  return (app === "crm" ? crmUrl : erpUrl).replace(/\/+$/, "");
}

export function renderNotificationDigest(params: {
  dealerName: string;
  items: DigestItem[];
  erpUrl: string;
  crmUrl: string;
  /** A quién va el resumen: el dueño (por omisión) o el oficial de cumplimiento designado. */
  recipient?: "owner" | "officer";
}): DigestEmail {
  const count = params.items.length;
  const subject = `${params.dealerName}: ${count} novedad(es) en Autiva`;

  const rows = params.items
    .map((item) => {
      const title = escapeHtml(item.title);
      const heading = item.link
        ? `<a href="${escapeHtml(baseUrl(item.app, params.erpUrl, params.crmUrl) + item.link)}" style="color:#0ea5e9;text-decoration:none">${title}</a>`
        : title;
      const body = item.body ? `<p style="margin:4px 0 0;color:#475569;font-size:14px">${escapeHtml(item.body)}</p>` : "";
      return `<li style="margin:0 0 14px">${heading}${body}</li>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">
      <h1 style="margin:0 0 4px;font-size:20px">Resumen de ${escapeHtml(params.dealerName)}</h1>
      <p style="margin:0 0 20px;color:#64748b;font-size:14px">${count} novedad(es) desde el último correo.</p>
      <ul style="margin:0;padding-left:18px">${rows}</ul>
      <p style="margin:24px 0 0;color:#94a3b8;font-size:12px">Autiva · ${params.recipient === "officer" ? "Avisos de cumplimiento para el oficial designado del concesionario." : "Notificaciones automáticas para el owner del concesionario."}</p>
    </div>
  </body>
</html>`;

  return { subject, html };
}
