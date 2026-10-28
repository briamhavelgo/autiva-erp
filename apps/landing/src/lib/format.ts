export function fmtDate(date: string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium" }).format(new Date(date));
}

export function fmtDateTime(date: string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeStyle: "short" }).format(new Date(date));
}

export const ACTION_LABELS: Record<string, string> = {
  create: "Creación",
  update: "Actualización",
  delete: "Eliminación",
  login: "Inicio de sesión",
  status_change: "Cambio de estado",
  cancelled: "Anulación",
  download: "Descarga",
  download_denied: "Descarga denegada",
  ncf: "Emisión NCF",
  custom: "Evento"
};

export const PLAN_LABELS: Record<string, string> = {
  starter: "Starter",
  pro: "Pro"
};

export const DEALER_STATUS_LABELS: Record<string, string> = {
  trial: "Prueba",
  active: "Activo",
  suspended: "Suspendido"
};

export const USER_ROLES = ["owner", "admin", "manager", "sales", "finance", "service", "mechanic", "viewer"] as const;

export const USER_ROLE_LABELS: Record<string, string> = {
  owner: "Dueño",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Solo lectura"
};

export const DEMO_STATUS_LABELS: Record<string, string> = {
  new: "Nueva",
  contacted: "Contactada",
  converted: "Convertida",
  rejected: "Rechazada"
};
