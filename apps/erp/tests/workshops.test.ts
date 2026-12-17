import { describe, expect, it } from "vitest";
import {
  exitWorkshopError,
  isWorkshopKind,
  parseWorkshopForm,
  reasonUsesWorkshop,
  workshopKindLabel,
  WORKSHOP_TEXT_LIMITS
} from "@/lib/workshops";

describe("parseWorkshopForm", () => {
  it("solo exige el nombre y toma «externo» por defecto", () => {
    const parsed = parseWorkshopForm({ name: "  Taller El Rápido  " });
    expect(parsed).toEqual({
      ok: true,
      value: {
        name: "Taller El Rápido",
        kind: "external",
        contactName: null,
        phone: null,
        email: null,
        address: null,
        specialty: null,
        notes: null,
        branchId: null
      }
    });
  });

  it("rechaza un nombre vacío o de espacios", () => {
    expect(parseWorkshopForm({ name: "   " })).toEqual({ ok: false, error: "El nombre del taller es obligatorio" });
    expect(parseWorkshopForm({})).toEqual({ ok: false, error: "El nombre del taller es obligatorio" });
  });

  it("acepta un taller propio con todos los datos y guarda vacío como null", () => {
    const parsed = parseWorkshopForm({
      name: "Taller propio",
      kind: "own",
      contact_name: "Luis",
      phone: "809-555-0101",
      email: "taller@ejemplo.do",
      address: "",
      specialty: "Mecánica general",
      notes: "  ",
      branch_id: "b1"
    });
    expect(parsed).toMatchObject({
      ok: true,
      value: { kind: "own", contactName: "Luis", phone: "809-555-0101", email: "taller@ejemplo.do", address: null, specialty: "Mecánica general", notes: null, branchId: "b1" }
    });
  });

  it("trata «none» como sin sucursal", () => {
    expect(parseWorkshopForm({ name: "X", branch_id: "none" })).toMatchObject({ ok: true, value: { branchId: null } });
  });

  it("rechaza un tipo desconocido y un correo mal formado", () => {
    expect(parseWorkshopForm({ name: "X", kind: "mixto" })).toEqual({ ok: false, error: "El tipo de taller no es válido" });
    expect(parseWorkshopForm({ name: "X", email: "no-es-correo" })).toEqual({ ok: false, error: "El correo del taller no es válido" });
  });

  it("rechaza textos que superan los límites de la tabla", () => {
    const tooLong = (n: number) => "a".repeat(n + 1);
    expect(parseWorkshopForm({ name: tooLong(WORKSHOP_TEXT_LIMITS.name) })).toMatchObject({ ok: false });
    expect(parseWorkshopForm({ name: "X", phone: tooLong(WORKSHOP_TEXT_LIMITS.phone) })).toMatchObject({ ok: false, error: expect.stringContaining("teléfono") });
    expect(parseWorkshopForm({ name: "X", notes: tooLong(WORKSHOP_TEXT_LIMITS.notes) })).toMatchObject({ ok: false, error: expect.stringContaining("notas") });
  });
});

describe("tipo y motivo", () => {
  it("reconoce los tipos y los muestra en español", () => {
    expect(isWorkshopKind("own")).toBe(true);
    expect(isWorkshopKind("external")).toBe(true);
    expect(isWorkshopKind("otro")).toBe(false);
    expect(workshopKindLabel("own")).toBe("Propio");
    expect(workshopKindLabel("external")).toBe("Externo");
    expect(workshopKindLabel("raro")).toBe("raro");
    expect(workshopKindLabel(null)).toBe("-");
  });

  it("solo taller y pintura usan un taller", () => {
    expect(reasonUsesWorkshop("workshop")).toBe(true);
    expect(reasonUsesWorkshop("paint")).toBe(true);
    expect(reasonUsesWorkshop("test_drive")).toBe(false);
    expect(reasonUsesWorkshop("internal_transfer")).toBe(false);
    expect(reasonUsesWorkshop(null)).toBe(false);
  });
});

describe("exitWorkshopError", () => {
  it("no valida nada si no se eligió taller", () => {
    expect(exitWorkshopError("test_drive", null, null)).toBeNull();
    expect(exitWorkshopError("workshop", null, "")).toBeNull();
  });

  it("rechaza un taller con un motivo que no lo usa", () => {
    expect(exitWorkshopError("delivery", { is_active: true }, "w1")).toBe("El taller solo aplica a un movimiento de taller o de pintura.");
  });

  it("rechaza un taller inexistente o inactivo", () => {
    expect(exitWorkshopError("workshop", null, "w1")).toBe("Taller no encontrado");
    expect(exitWorkshopError("paint", { is_active: false }, "w1")).toBe("El taller no está activo.");
  });

  it("acepta un taller activo con taller o pintura", () => {
    expect(exitWorkshopError("workshop", { is_active: true }, "w1")).toBeNull();
    expect(exitWorkshopError("paint", { is_active: true }, "w1")).toBeNull();
  });
});
