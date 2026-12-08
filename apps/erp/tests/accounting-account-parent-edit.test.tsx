import { describe, expect, it } from "vitest";
import { getAccountParentOptions } from "../src/app/(dashboard)/accounting/accounting-client";

describe("account parent edit options", () => {
  it("keeps only the inherited different-type parent as an exception", () => {
    const account = {
      id: "child",
      code: "1101",
      name: "Caja hija",
      type: "asset",
      is_active: true,
      is_postable: true,
      parent_id: "legacy-parent"
    } satisfies Parameters<typeof getAccountParentOptions>[0];
    const accounts = [
      account,
      { id: "legacy-parent", code: "4000", name: "Ingresos heredados", type: "income", is_active: true, is_postable: false, parent_id: null },
      { id: "asset-parent", code: "1100", name: "Activos", type: "asset", is_active: true, is_postable: false, parent_id: null },
      { id: "other-income", code: "5000", name: "Otro ingreso", type: "income", is_active: true, is_postable: false, parent_id: null }
    ] satisfies Parameters<typeof getAccountParentOptions>[1];

    expect(getAccountParentOptions(account, accounts).map(({ id }) => id)).toEqual(["legacy-parent", "asset-parent"]);
  });
});
