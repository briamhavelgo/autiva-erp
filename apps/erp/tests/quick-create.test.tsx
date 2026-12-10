import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addCreatedOption, mergeCreatedNames, mergeCreatedOptions } from "@/lib/quick-create";

import { QuickCreateLabel } from "@/components/quick-create-label";
import { QuickCreateDialog } from "@/components/quick-create-dialog";

describe("alta rápida: opciones del selector", () => {
  const base = [{ id: "a", name: "Caja" }, { id: "b", name: "Banco" }];

  it("agrega las opciones creadas después de las que trajo la página", () => {
    expect(mergeCreatedOptions(base, [{ id: "c", name: "Nueva" }]).map((option) => option.id)).toEqual(["a", "b", "c"]);
  });

  it("no duplica una opción que la página ya trae", () => {
    expect(mergeCreatedOptions(base, [{ id: "b", name: "Banco" }, { id: "c", name: "Nueva" }]).map((option) => option.id)).toEqual(["a", "b", "c"]);
  });

  it("no cambia la lista base", () => {
    mergeCreatedOptions(base, [{ id: "c", name: "Nueva" }]);
    expect(base).toHaveLength(2);
  });

  it("reemplaza por id un dato creado de nuevo en vez de repetirlo", () => {
    const first = addCreatedOption([], { id: "c", name: "Uno" });
    const second = addCreatedOption(first, { id: "c", name: "Dos" });
    expect(second).toEqual([{ id: "c", name: "Dos" }]);
  });

  it("compara los motivos sin distinguir mayúsculas", () => {
    expect(mergeCreatedNames(["Ajuste"], ["ajuste", "Cierre"])).toEqual(["Ajuste", "Cierre"]);
  });
});

describe("QuickCreateLabel", () => {
  it("muestra la etiqueta del campo con el acceso «＋ Nuevo»", () => {
    const html = renderToStaticMarkup(createElement(QuickCreateLabel, { htmlFor: "campo", onCreate: () => undefined, children: "Motivo" }));

    expect(html).toContain("Motivo");
    expect(html).toContain("＋ Nuevo");
    expect(html).toContain('type="button"');
    expect(html).toContain('for="campo"');
  });

  it("usa el género que se le indique y no envía el formulario del padre", () => {
    const html = renderToStaticMarkup(createElement(QuickCreateLabel, { onCreate: () => undefined, createLabel: "Nueva", children: "Cuenta" }));

    expect(html).toContain("＋ Nueva");
    expect(html).not.toContain('type="submit"');
  });
});

describe("QuickCreateDialog", () => {
  it("no dibuja nada mientras está cerrado", () => {
    const html = renderToStaticMarkup(createElement(QuickCreateDialog, {
      open: false,
      onOpenChange: () => undefined,
      title: "Nuevo motivo",
      submitLabel: "Agregar",
      action: async () => ({}),
      getCreated: () => undefined,
      onCreated: () => undefined,
      children: createElement("input", { name: "name" })
    }));

    expect(html).toBe("");
  });
});
