import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(__dirname, "../../..");
const packPath = path.join(repoRoot, "docs/plantillas-ventas");
const catalog = JSON.parse(fs.readFileSync(path.join(packPath, "catalogo.json"), "utf8")) as {
  templates: Array<{ code: string; file: string; status: string; variables: string[]; pending_variables?: string[] }>;
  missingSourceDocuments: string[];
};

describe("sales template pack drafts", () => {
  it("keeps source-missing intake forms documented as pending content", () => {
    expect(catalog.missingSourceDocuments).toEqual(["conozca_cliente", "solicitud_credito"]);
    for (const code of catalog.missingSourceDocuments) {
      expect(catalog.templates.find((template) => template.code === code)?.status).toBe("pending_content");
    }
  });

  it("keeps contract, receipt, and settlement drafts limited to resolved and dealer-configured variables", () => {
    const allowedVariables = new Set([
      "order_no", "sale_date", "sale_day", "sale_month", "sale_year", "issue_date", "issue_day", "issue_month", "issue_year",
      "sale_currency", "sale_price", "authorized_additional_fees_total", "total_amount", "initial_payment", "financed_amount",
      "interest_rate", "term_months", "dealer_interest_rate", "dealer_term_months", "dealer_financed_amount", "lender_name", "creditor_legal_name",
      "creditor_rnc", "customer_name", "customer_document", "customer_nationality", "customer_civil_status", "customer_address",
      "buyer_name", "buyer_document", "buyer_address", "buyer_nationality", "buyer_civil_status",
      "seller_name", "seller_document", "seller_address", "dealer_legal_name", "dealer_rnc", "dealer_manager_name", "salesperson_name",
      "vehicle_make", "vehicle_model", "vehicle_year", "vehicle_type", "vehicle_color", "vehicle_vin", "vehicle_plate",
      "vehicle_stock_no", "vehicle_mileage", "delivery_date", "prepared_by", "settlement_summary", "verified_payments_summary",
      "pending_disbursements_summary", "trade_in_settlement_summary", "closing_conditions",
      "external_financier_name", "external_financing_rate", "external_financing_currency", "external_financing_amount",
      "external_financing_gps_insurance_basis"
    ]);

    for (const code of ["contrato_venta_vehiculo", "declaracion_responsabilidad_recepcion", "cuadre_operacion", "cierre_operacion", "venta_firmada_vehiculo_recibido"]) {
      const entry = catalog.templates.find((template) => template.code === code);
      expect(entry, `${code} must be in the catalog`).toBeDefined();
      expect(entry!.status).toBe("draft");
      const content = fs.readFileSync(path.join(packPath, entry!.file), "utf8");
      const contentVariables = Array.from(new Set(Array.from(content.matchAll(/\{\{([a-z0-9_]+)\}\}/g), (match) => match[1])));
      expect(entry!.variables).toEqual(expect.arrayContaining(contentVariables));
      const uncapturable = entry!.variables.filter((variable) => !allowedVariables.has(variable));
      if (code === "venta_firmada_vehiculo_recibido") {
        expect(entry!.pending_variables).toEqual(expect.arrayContaining([
          "city", "attorney_name", "notary_name", "notary_jurisdiction", "notary_license",
          "registration_recipient_name", "registration_recipient_document",
          "trade_in_vehicle_registration_no", "trade_in_vehicle_registration_date"
        ]));
      } else {
        expect(uncapturable, `${code} must declare uncapturable variables as pending`).toEqual(entry!.pending_variables ?? []);
        expect(entry!.pending_variables ?? []).toEqual(expect.arrayContaining(uncapturable));
      }
      expect(content).not.toMatch(/Alfa Global|7\s*%/i);
    }
  });
});
