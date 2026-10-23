/**
 * Decide a dónde mandar a un usuario cuyo dealer todavía no completó /setup.
 * Devuelve null cuando el dealer ya está configurado (o no hay dealer).
 */
export function dealerSetupRedirect(
  role: string | null | undefined,
  dealer: { setup_completed_at: string | null } | null | undefined
): "/setup" | "/setup/pending" | null {
  if (!dealer || dealer.setup_completed_at) return null;
  return role === "owner" ? "/setup" : "/setup/pending";
}
