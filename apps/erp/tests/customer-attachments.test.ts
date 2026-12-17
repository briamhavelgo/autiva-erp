import { describe, expect, it } from "vitest";
import {
  CUSTOMER_ATTACHMENT_KINDS,
  CUSTOMER_ATTACHMENT_KIND_LABELS,
  canRemoveCustomerAttachments,
  canViewCustomerAttachments,
  customerAttachmentPath,
  formatAttachmentSize,
  isCustomerAttachmentKind
} from "@/lib/customer-attachments";
import { canEditModule } from "@/lib/permissions";

const DEALER = "d0000000-0000-4000-8000-000000000001";
const CUSTOMER = "c0000000-0000-4000-8000-000000000002";
const FILE_ID = "f0000000-0000-4000-8000-000000000003";

describe("customerAttachmentPath", () => {
  it("guarda el archivo en la carpeta del dealer y del cliente, con un nombre seguro", () => {
    expect(customerAttachmentPath(DEALER, CUSTOMER, FILE_ID, "Cédula frente.pdf"))
      .toBe(`${DEALER}/${CUSTOMER}/${FILE_ID}-Cedula_frente.pdf`);
  });

  it("no deja que el nombre del archivo cambie de carpeta", () => {
    const path = customerAttachmentPath(DEALER, CUSTOMER, FILE_ID, "../../otro-dealer/robo.pdf");
    expect(path.startsWith(`${DEALER}/${CUSTOMER}/`)).toBe(true);
    expect(path.slice(`${DEALER}/${CUSTOMER}/`.length)).not.toContain("/");
  });
});

describe("tipos de documento", () => {
  it("reconoce los tipos de documento del expediente del cliente", () => {
    expect([...CUSTOMER_ATTACHMENT_KINDS]).toEqual([
      "identity",
      "address_proof",
      "company_registry",
      "power_of_attorney",
      "funds_origin",
      "cash_report_receipt",
      "authorization",
      "other"
    ]);
    expect(isCustomerAttachmentKind("identity")).toBe(true);
    expect(isCustomerAttachmentKind("pasaporte")).toBe(false);
    expect(isCustomerAttachmentKind(undefined)).toBe(false);
  });

  it("tiene una etiqueta para cada tipo", () => {
    for (const kind of CUSTOMER_ATTACHMENT_KINDS) expect(CUSTOMER_ATTACHMENT_KIND_LABELS[kind]).toBeTruthy();
  });
});

describe("permisos de los documentos del cliente", () => {
  it("leen los mismos roles que editan clientes (no el de solo lectura ni servicio)", () => {
    for (const role of ["owner", "admin", "manager", "sales", "finance"]) {
      expect(canViewCustomerAttachments(role)).toBe(true);
      expect(canEditModule(role, "customers")).toBe(true);
    }
    for (const role of ["viewer", "service", "mechanic", null, undefined, ""]) {
      expect(canViewCustomerAttachments(role)).toBe(false);
    }
  });

  it("retiran solo dueño, administrador y gerente", () => {
    for (const role of ["owner", "admin", "manager"]) expect(canRemoveCustomerAttachments(role)).toBe(true);
    for (const role of ["sales", "finance", "viewer", "service", null]) expect(canRemoveCustomerAttachments(role)).toBe(false);
  });
});

describe("formatAttachmentSize", () => {
  it("muestra KB para archivos pequeños y MB para los grandes", () => {
    expect(formatAttachmentSize(500)).toBe("1 KB");
    expect(formatAttachmentSize(2048)).toBe("2 KB");
    expect(formatAttachmentSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
