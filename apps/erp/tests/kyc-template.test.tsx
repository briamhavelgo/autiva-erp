import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { GLOBAL_DOCUMENT_CATALOG } from "@/lib/document-process-rules";
import { extractTemplateVariables } from "@/lib/document-template-studio-shared";
import { buildSaleDocumentVariables, findMissingTemplateVariables, interpolateTemplateContent } from "@/lib/sale-document-data";
import { TemplateMarkdownPdf } from "@/lib/pdf-documents";
import { KYC_FORM_VARIABLE_KEYS } from "@/lib/kyc-form-variables";

const repoRoot = path.resolve(__dirname, "../../..");
const content = fs.readFileSync(path.join(repoRoot, "docs/plantillas-ventas/conozca_cliente.md"), "utf8").replace(/\r\n/g, "\n");

const variables = buildSaleDocumentVariables({
  order: { order_no: "OV-2026-0001", sale_currency: "DOP", sale_price: 900000, down_payment: 0, financed_amount: 0, total: 900000 },
  chargeableFeesTotal: 0,
  dealer: { name: "Demo Motors", legal_name: "Demo Motors SRL", rnc: "1-30-00000-1" },
  customer: { full_name: "Pedro Antonio Jiménez", document: "001-0000000-1" },
  vehicle: null
});

describe("plantilla «Conozca su Cliente»", () => {
  it("usa solo variables que toda venta resuelve, para poder emitirse sin datos manuales", () => {
    const required = extractTemplateVariables(content);
    expect(required).toEqual(expect.arrayContaining(["customer_document", "customer_name", "dealer_legal_name", "dealer_rnc", "issue_date", "order_no"]));
    expect(required.filter((key) => !key.startsWith("kyc_")).sort()).toEqual(["customer_document", "customer_name", "dealer_legal_name", "dealer_rnc", "issue_date", "order_no"]);
    expect(required.filter((key) => key.startsWith("kyc_")).sort()).toEqual([...KYC_FORM_VARIABLE_KEYS].sort());
    expect(findMissingTemplateVariables(required, variables)).toEqual([]);
    expect(interpolateTemplateContent(content, variables)).not.toMatch(/\{\{/);
  });

  it("pide los datos mínimos del art. 23 de la Norma 02-2018 y lo que exige la debida diligencia", () => {
    for (const expected of [
      "Persona física",
      "Persona jurídica",
      "Nacionalidad",
      "País de residencia",
      "Dirección completa",
      "Teléfono",
      "Profesión u ocupación",
      "Registro Mercantil",
      "Actividad principal",
      "REPRESENTANTE",
      "BENEFICIARIOS FINALES",
      "ORIGEN DE LOS FONDOS",
      "PERSONA EXPUESTA POLÍTICAMENTE",
      "Consejo de Seguridad de la ONU",
      "Aprobación de la alta gerencia",
      "DOCUMENTOS QUE SE ANEXAN",
      "Firma del cliente"
    ]) {
      expect(content, expected).toContain(expected);
    }
  });

  it("no depende de un dealer concreto ni de una cifra de umbral sin verificar", () => {
    expect(content).not.toMatch(/Tanque|Alfa Global/i);
    expect(content).not.toMatch(/\d+\s*%/);
  });

  it("está en el catálogo global como formulario generable que el cliente firma", () => {
    const def = GLOBAL_DOCUMENT_CATALOG.find((item) => item.code === "conozca_cliente");
    expect(def).toMatchObject({
      family: "formularios",
      processCode: "registro_evaluacion_cliente",
      stage: "before_confirm",
      fulfillmentMode: "generable",
      requiresGeneration: true,
      requiresSignature: true,
      requiresExternalEvidence: false,
      requiredSigners: ["Cliente"],
      fileName: "conozca_cliente.md"
    });
  });

  it("se renderiza como un PDF válido de varias páginas", async () => {
    const buffer = await renderToBuffer(
      <TemplateMarkdownPdf
        compact
        dealer={{ name: "Demo Motors", legalName: "Demo Motors SRL", rnc: "1-30-00000-1", address: null, phone: null, email: null, logoUrl: null }}
        title="Formulario Conozca su Cliente"
        orderNo="OV-2026-0001"
        date="2026-12-15"
        markdownContent={interpolateTemplateContent(content, variables)}
      />
    );
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
