import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(dashboard)/users/actions", () => ({ updateUserPermissionsAction: vi.fn() }));

import { PermissionsMatrix } from "@/app/(dashboard)/users/user-permissions-dialog";

const user = { id: "u-1", full_name: "Ana", role: "sales" };

function render(overrides: Record<string, boolean>, actorPermissions: string[] = ["finance.view", "inventory.view"]) {
  return renderToStaticMarkup(<PermissionsMatrix user={user} overrides={overrides} actorPermissions={actorPermissions} />);
}

describe("PermissionsMatrix", () => {
  it("muestra el valor del rol y no prepara cambios si no se toca nada", () => {
    const html = render({});
    expect(html).toContain("Sin cambios pendientes");
    expect(html).toContain("Crear orden de venta");
    expect(html).not.toContain('type="hidden"');
  });

  it("marca como concedido o quitado lo que un ajuste cambia respecto al rol", () => {
    const html = render({ "finance.view": true, "sales.cancel": false });
    expect(html).toContain("Concedido");
    expect(html).toContain("Quitado");
    expect(html).toContain("Ajustes actuales sobre el rol: 2");
  });

  it("no deja conceder lo que quien edita no tiene, pero sí mantener lo ya concedido", () => {
    const html = render({}, []);
    // Sin ese permiso del editor, «Ver finanzas» (que el rol de ventas no incluye) queda deshabilitado.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*id="perm-finance.view"/);
    // Con el permiso del editor, la misma casilla queda disponible.
    expect(render({}, ["finance.view"])).not.toMatch(/<button[^>]*disabled=""[^>]*id="perm-finance.view"/);
  });
});
