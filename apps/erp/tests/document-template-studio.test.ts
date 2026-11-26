import { describe, expect, it } from "vitest";
import {
  TEMPLATE_ASSIGNMENT_OPTIONS,
  detectUnparameterizedBlanks,
  editorHtmlToMarkdown,
  extractTemplateVariables,
  markdownToEditorHtml,
  renderTemplatePreview,
  renderTemplatePreviewHtml
} from "@/lib/document-template-studio";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

describe("document template studio helpers", () => {
  it("extracts unique variables in order and detects unparameterized blanks", () => {
    const text = "Yo {{customer_name}}, cédula {{customer_document}}, compro a {{dealer_legal_name}} ({{customer_name}}). Firma: ______";
    expect(extractTemplateVariables(text)).toEqual([
      "customer_name",
      "customer_document",
      "dealer_legal_name"
    ]);
    expect(detectUnparameterizedBlanks(text)).toBe(1);
  });

  it("renders preview with synthetic catalog values and preserves unknown keys", () => {
    const preview = renderTemplatePreview("Cliente: {{customer_name}} · Custom: {{custom_field}}");
    expect(preview).toBe("Cliente: Cliente Demo · Custom: [custom_field]");
  });

  it("includes every official ERP sale document code in assignment options", () => {
    const optionCodes = new Set(TEMPLATE_ASSIGNMENT_OPTIONS.map((item) => item.code));
    for (const code of Object.keys(SALE_DOCUMENT_LABELS)) {
      expect(optionCodes.has(code)).toBe(true);
    }
  });

  it("converts markdown to Word-style editor HTML with readable chips and round-trips back to markdown", () => {
    const md = "# Contrato de Venta\n\nYo **{{customer_name}}**, compro:\n\n- Vehículo {{vehicle_make}}";
    const html = markdownToEditorHtml(md);
    expect(html).toContain("<h1>Contrato de Venta</h1>");
    expect(html).toContain('data-template-var="customer_name"');
    expect(html).toContain("Nombre del cliente");
    expect(html).toContain("<ul><li>Vehículo");

    const back = editorHtmlToMarkdown(html);
    expect(back).toContain("# Contrato de Venta");
    expect(back).toContain("**{{customer_name}}**");
    expect(back).toContain("- Vehículo {{vehicle_make}}");
  });

  it("renders rich HTML preview with highlighted sample values", () => {
    const html = renderTemplatePreviewHtml("Comprador: {{customer_name}}");
    expect(html).toContain("<mark");
    expect(html).toContain("Cliente Demo");
  });
});
