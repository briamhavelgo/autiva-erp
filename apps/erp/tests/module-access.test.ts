import { describe, expect, it } from "vitest";
import { canAccessPath } from "@/lib/module-access-path";

describe("canAccessPath", () => {
  it("bloquea módulos no permitidos para el rol", () => {
    expect(canAccessPath("sales", "/users")).toBe(false);
    expect(canAccessPath("finance", "/users")).toBe(false);
    expect(canAccessPath("sales", "/settings")).toBe(false);
    expect(canAccessPath("viewer", "/settings")).toBe(false);
    expect(canAccessPath("manager", "/settings")).toBe(false);
  });

  it("permite lectura según canViewModule", () => {
    expect(canAccessPath("viewer", "/users")).toBe(true);
    expect(canAccessPath("manager", "/audit")).toBe(true);
    expect(canAccessPath("viewer", "/inventory")).toBe(true);
    expect(canAccessPath("owner", "/settings")).toBe(true);
    expect(canAccessPath("admin", "/settings/ecf")).toBe(true);
  });

  it("Facturación e Impuestos comparten el permiso del módulo de comprobantes fiscales", () => {
    for (const path of ["/facturacion", "/impuestos", "/impuestos/606", "/impuestos/606/new", "/impuestos/declaraciones", "/ncf", "/ncf/606"]) {
      expect(canAccessPath("owner", path)).toBe(true);
      expect(canAccessPath("finance", path)).toBe(true);
      expect(canAccessPath("viewer", path)).toBe(true);
      expect(canAccessPath("sales", path)).toBe(false);
      expect(canAccessPath("service", path)).toBe(false);
      expect(canAccessPath("mechanic", path)).toBe(false);
    }
    expect(canAccessPath("sales", "/impuestos-demo")).toBe(true);
  });

  it("Conduces comparte el permiso del módulo de inventario", () => {
    for (const path of ["/conduces", "/conduces/abc"]) {
      expect(canAccessPath("owner", path)).toBe(true);
      expect(canAccessPath("viewer", path)).toBe(true);
      for (const role of ["sales", "finance", "service", "mechanic", "manager"] as const) {
        expect(canAccessPath(role, path)).toBe(canAccessPath(role, "/inventory"));
      }
    }
  });

  it("Contabilidad y Rentabilidad siguen el permiso de Finanzas y mandan a Acceso denegado, no a «no encontrado»", () => {
    for (const path of ["/accounting", "/accounting/journal", "/accounting/reports", "/reports/profitability"]) {
      for (const role of ["owner", "admin", "manager", "finance", "viewer"]) expect(canAccessPath(role, path)).toBe(true);
      for (const role of ["sales", "service", "mechanic"]) expect(canAccessPath(role, path)).toBe(false);
    }
    // Los demás informes siguen decidiendo por su propia categoría.
    expect(canAccessPath("sales", "/reports")).toBe(true);
    expect(canAccessPath("sales", "/reports/sales")).toBe(true);
    expect(canAccessPath("sales", "/accounting-demo")).toBe(true);
  });

  it("el contrato exige poder ver Ventas", () => {
    for (const role of ["owner", "admin", "manager", "sales", "viewer"]) expect(canAccessPath(role, "/contracts/abc")).toBe(true);
    for (const role of ["finance", "service", "mechanic"]) expect(canAccessPath(role, "/contracts/abc")).toBe(false);
  });

  it("la factura se abre con Comprobantes fiscales o con Ventas", () => {
    for (const role of ["owner", "admin", "manager", "finance", "sales", "viewer"]) expect(canAccessPath(role, "/invoices/abc")).toBe(true);
    for (const role of ["service", "mechanic"]) expect(canAccessPath(role, "/invoices/abc")).toBe(false);
    expect(canAccessPath("service", "/invoices-demo")).toBe(true);
  });

  it("el panel de Cumplimiento es para dueño, administrador, gerente y finanzas", () => {
    for (const path of ["/compliance", "/compliance/registro"]) {
      for (const role of ["owner", "admin", "manager", "finance"]) expect(canAccessPath(role, path)).toBe(true);
      for (const role of ["sales", "service", "mechanic", "viewer"]) expect(canAccessPath(role, path)).toBe(false);
    }
    expect(canAccessPath("sales", "/compliance-demo")).toBe(true);
  });

  it("el registro de operaciones sospechosas es de quien puede ser oficial: dueño, administrador, gerente y finanzas (art. 39)", () => {
    // El layout comprueba además que gerente y finanzas sean el oficial designado.
    for (const path of ["/compliance/ros", "/compliance/ros/abc"]) {
      for (const role of ["owner", "admin", "manager", "finance"]) expect(canAccessPath(role, path)).toBe(true);
      for (const role of ["sales", "service", "mechanic", "viewer"]) expect(canAccessPath(role, path)).toBe(false);
    }
    expect(canAccessPath("manager", "/compliance")).toBe(true);
    expect(canAccessPath("manager", "/compliance/rosa")).toBe(true);
  });

  it("cubre subrutas y no confunde prefijos parecidos", () => {
    expect(canAccessPath("finance", "/users/invitations")).toBe(false);
    expect(canAccessPath("sales", "/settings-backup")).toBe(true);
    expect(canAccessPath("sales", "/dashboard")).toBe(true);
  });
});
