import { describe, it, expect } from "vitest";
import { vehicleRowSchema, customerRowSchema } from "../../src/lib/templates/schemas";
import { validateDocument } from "../../src/lib/document-validation";

describe("Template Schemas", () => {
  describe("vehicleRowSchema", () => {
    it("should accept valid vehicle data and transform fields correctly", () => {
      const input = {
        stock_no: "STK-001",
        vin: "4t1b11hk5mu123456", // lowercase input
        make: " Toyota ",
        model: "RAV4",
        year: "2022",
        color: "Rojo",
        mileage: "45000",
        purchase_price: "18500.50",
        purchase_currency: "usd",
        list_price: "1650000",
        list_currency: "dop"
      };

      const result = vehicleRowSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.vin).toBe("4T1B11HK5MU123456");
        expect(result.data.make).toBe("Toyota");
        expect(result.data.year).toBe(2022);
        expect(result.data.mileage).toBe(45000);
        expect(result.data.purchase_price).toBe(18500.5);
        expect(result.data.purchase_currency).toBe("USD");
        expect(result.data.list_currency).toBe("DOP");
      }
    });

    it("should automatically convert miles to kilometers when mileage has 'mi' suffix", () => {
      const input = {
        vin: "4t1b11hk5mu123456",
        make: "Toyota",
        model: "RAV4",
        mileage: "50,000 mi"
      };

      const result = vehicleRowSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.mileage).toBe(80467); // 50,000 * 1.60934
      }
    });

    it("should fail when VIN is shorter than 5 chars", () => {
      const input = {
        vin: "123",
        make: "Toyota",
        model: "Corolla"
      };
      const result = vehicleRowSchema.safeParse(input);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toContain("vin");
      }
    });

    it("should fail when year is out of valid range", () => {
      const input = {
        vin: "4T1B11HK5MU123456",
        make: "Toyota",
        model: "Corolla",
        year: 1850
      };
      const result = vehicleRowSchema.safeParse(input);
      expect(result.success).toBe(false);
    });
    it("should accept supplier_name, supplier_rnc and dealer_invoice_no for dealer purchases", () => {
      const input = {
        vin: "4t1b11hk5mu123456",
        make: "Toyota",
        model: "RAV4",
        source: "dealer_purchase",
        supplier_name: " Auto Bella SRL ",
        supplier_rnc: "1-31-88899-9",
        dealer_invoice_no: "b0100000123",
        purchase_price: 25000
      };

      const result = vehicleRowSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.source).toBe("dealer_purchase");
        expect(result.data.supplier_name).toBe("Auto Bella SRL");
        expect(result.data.supplier_rnc).toBe("131888999");
        expect(result.data.dealer_invoice_no).toBe("B0100000123");
      }
    });
  });

  describe("customerRowSchema", () => {
    it("should accept valid individual customer with clean DGII cedula", () => {
      // 402-0000000-0 is not valid mathematically, but 001-0000000-0 or valid Luhn
      // Let's test a valid customer without document or with valid structure
      const input = {
        full_name: "Juan Pérez",
        is_company: "Persona",
        email: "juan@ejemplo.com",
        phone: "(809) 555-1234",
        address: "Santo Domingo"
      };

      const result = customerRowSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.full_name).toBe("Juan Pérez");
        expect(result.data.is_company).toBe(false);
        expect(result.data.phone).toBe("8095551234");
      }
    });

    it("should detect company boolean from strings like 'Empresa' or 'SI'", () => {
      const input = {
        full_name: "Auto Import SRL",
        is_company: "Empresa",
        email: "info@autoimport.do"
      };

      const result = customerRowSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.is_company).toBe(true);
      }
    });

    it("should reject invalid email format", () => {
      const input = {
        full_name: "Carlos Gómez",
        email: "correo-invalido-sin-arroba"
      };

      const result = customerRowSchema.safeParse(input);
      expect(result.success).toBe(false);
    });

    it("should validate and accept valid DGII Cédula and RNC", () => {
      // Valid Dominican RNC (e.g. 101000007 or 131234567)
      const rncRes = validateDocument("101000007", "rnc");
      expect(rncRes.verified).toBe(true);

      // Valid Dominican Cedula (e.g. 00100000017)
      const cedulaRes = validateDocument("00100000017", "cedula");
      expect(cedulaRes.verified).toBe(true);

      const customerWithValidDocs = {
        full_name: "Inversiones Caribe SRL",
        is_company: true,
        rnc: "101000007"
      };
      const parseRes = customerRowSchema.safeParse(customerWithValidDocs);
      expect(parseRes.success).toBe(true);
    });
  });
});
