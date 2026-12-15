import type { createSupabaseServerClient } from "@autiva/database";
import type { Database } from "@autiva/database/types";
import { readPaginatedRows } from "./read-paginated-rows";

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AccountingAccount = Pick<
  Database["public"]["Tables"]["accounting_accounts"]["Row"],
  "id" | "code" | "name" | "parent_id" | "type" | "is_active" | "is_postable"
>;

export async function loadYearCloseResultAccountOptions(supabase: Supabase, dealerId: string) {
  const accounts: AccountingAccount[] = await readPaginatedRows(
    (from, to) => supabase
      .from("accounting_accounts")
      .select("id, code, name, parent_id, type, is_active, is_postable")
      .eq("dealer_id", dealerId)
      .order("id")
      .range(from, to),
    1000,
    Number.MAX_SAFE_INTEGER,
    { failOnIncomplete: true }
  );
  const parentIds = new Set(accounts.map((account) => account.parent_id).filter((id): id is string => id !== null));

  return accounts
    .filter((account) => account.type === "equity" && account.is_active && account.is_postable && !parentIds.has(account.id))
    .map(({ id, code, name }) => ({ id, code, name }));
}

export function yearCloseAccountLabel(
  options: ReadonlyArray<{ id: string; code: string; name: string }>,
  accountId: string | null | undefined
): string | null {
  if (!accountId) return null;
  const account = options.find((option) => option.id === accountId);
  return account ? `${account.code} · ${account.name}` : null;
}
