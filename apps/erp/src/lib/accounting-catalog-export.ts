export type CatalogStatusFilter = "active" | "all";

export type CatalogAccount = {
  id: string;
  parent_id: string | null;
  code: string;
  name: string;
  group_key: string;
  category?: string;
  level: number;
  is_postable: boolean;
  is_active: boolean;
};

export type CatalogRow = CatalogAccount & { depth: number };

const GROUP_LABELS: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingresos",
  expense: "Gastos",
  order: "Cuentas de orden"
};

export function catalogGroupLabel(groupKey: string) {
  return GROUP_LABELS[groupKey] ?? groupKey;
}

const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

export function parseCatalogStatus(value: string | null | undefined): CatalogStatusFilter {
  return value === "active" ? "active" : "all";
}

export function compareCatalogCodes(a: string, b: string): number {
  const byCode = collator.compare(a, b);
  if (byCode !== 0) return byCode;
  return a < b ? -1 : a > b ? 1 : 0;
}

const compareAccounts = (a: CatalogAccount, b: CatalogAccount) =>
  compareCatalogCodes(a.code, b.code) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function buildCatalogRows(accounts: CatalogAccount[], status: CatalogStatusFilter): CatalogRow[] {
  const visible = status === "active" ? accounts.filter((account) => account.is_active) : accounts;
  const byId = new Map(visible.map((account) => [account.id, account]));
  const children = new Map<string, CatalogAccount[]>();
  const roots: CatalogAccount[] = [];

  for (const account of visible) {
    const parent = account.parent_id ? byId.get(account.parent_id) : undefined;
    if (parent) {
      const siblings = children.get(parent.id) ?? [];
      siblings.push(account);
      children.set(parent.id, siblings);
    } else {
      roots.push(account);
    }
  }

  const rows: CatalogRow[] = [];
  const visited = new Set<string>();
  const walk = (list: CatalogAccount[], depth: number) => {
    for (const account of [...list].sort(compareAccounts)) {
      if (visited.has(account.id)) continue;
      visited.add(account.id);
      rows.push({ ...account, depth });
      const descendants = children.get(account.id);
      if (descendants) walk(descendants, depth + 1);
    }
  };

  walk(roots, 0);
  // Defensivo: un ciclo de parent_id dejaría nodos sin raíz.
  const orphans = visible.filter((account) => !visited.has(account.id));
  if (orphans.length > 0) walk(orphans, 0);

  return rows;
}
