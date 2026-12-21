import { resolvePermissions } from "@/lib/effective-permissions";

type SessionLike = { profile?: { role?: string | null; is_active?: boolean | null } | null } | null | undefined;

/**
 * Sustituto de `@/lib/user-permissions` para tests que ya simulan la sesión de `@autiva/auth`:
 * los permisos salen de los valores por defecto del rol de esa sesión (sin llamar a la base de datos).
 * Uso: `vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());`
 */
export async function sessionPermissionsModule() {
  const auth = (await import("@autiva/auth")) as unknown as Record<string, unknown>;

  async function readSession(): Promise<SessionLike> {
    for (const name of ["getSession", "requireActiveDealer", "requireSession"]) {
      try {
        const fn = auth[name];
        if (typeof fn !== "function") continue;
        // Si es un mock con llamadas previas, se usa la última sesión que devolvió: así no se consumen
        // los `mockResolvedValueOnce` ni cambian los conteos de llamadas que verifica cada prueba.
        const results = (fn as { mock?: { results: { type: string; value: unknown }[] } }).mock?.results;
        const last = results?.[results.length - 1];
        if (last && last.type === "return") return ((await last.value) as SessionLike) ?? null;
        return (await (fn as () => Promise<SessionLike>)()) ?? null;
      } catch {
        // La exportación no existe en el mock o la sesión falló: sin permisos.
      }
    }
    return null;
  }

  const getPermissions = async () => {
    const session = await readSession();
    const role = session?.profile?.role ?? null;
    return resolvePermissions(session?.profile?.is_active === false ? null : role);
  };
  return {
    getPermissions,
    getPermissionList: async () => [...(await getPermissions())].sort()
  };
}
