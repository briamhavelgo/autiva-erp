import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { ContractPdf, CuadrePdf, ReceiptPdf } from "@/lib/pdf-documents";

const outputDir = join(process.cwd(), "../../docs/evidencias/backlog-29-32/pdf-sinteticos");
const draftLabel = "BORRADOR DE PRUEBA — NO VÁLIDO PARA EMISIÓN";
const dealer = { name: "Dealer Sintético", legalName: "Dealer Sintético SRL", rnc: "1-00-00000-0", address: "Av. Prueba 1", phone: "809-000-0000", email: "qa@example.test", logoUrl: null };
const customer = { fullName: "Cliente Sintético", document: "Cédula No. 000-0000000-0", address: "Calle Prueba 1", phone: "809-000-0001" };
const vehicle = { make: "Toyota", model: "Corolla", year: 2020, vin: "VIN-SINTETICO-0001", stockNo: "STK-001", color: "Gris", mileage: 45000 };

function pdfBytes(buffer: Buffer | Uint8Array) {
  return new Uint8Array(buffer);
}

function writeOnce(name: string, bytes: Uint8Array) {
  const path = join(outputDir, name);
  if (!existsSync(path)) writeFileSync(path, bytes);
}

describe("synthetic documents", () => {
  it("genera contrato y cuadre de 900,000 + 20,000 = 920,000", async () => {
    mkdirSync(outputDir, { recursive: true });
    const contract = pdfBytes(await renderToBuffer(<ContractPdf
      dealer={dealer}
      orderNo="QA-920000"
      date="11 nov 2026"
      customer={{ fullName: customer.fullName, document: customer.document, address: customer.address }}
      vehicle={{ ...vehicle, stockNo: vehicle.stockNo }}
      price="RD$900,000.00"
      currency="DOP"
      downPayment="RD$200,000.00"
      bankFinanced="RD$700,000.00"
      term={12}
      rate={12}
      dealerFinanced="RD$0.00"
      dealerTerm={0}
      dealerRate={0}
      fees={[{ label: "Cargo adicional", amount: "RD$20,000.00" }]}
      nonChargeableFees={[{ label: "Marbete", amount: "RD$3,000.00", modeLabel: "Informativo" }]}
      financingInstitution="Banco Sintético"
      salesperson="Vendedor QA"
      total="RD$920,000.00"
      taxNote="Precio con ITBIS incluido; el desglose fiscal se emite en la factura."
      draftLabel={draftLabel}
    />));
    const cuadre = pdfBytes(await renderToBuffer(<CuadrePdf
      dealer={dealer}
      orderNo="QA-920000"
      date="11 nov 2026"
      customer={{ fullName: customer.fullName, document: customer.document }}
      vehicle={vehicle}
      currency="DOP"
      price={900000}
      downPayment={200000}
      bankFinanced={700000}
      dealerFinanced={0}
      fees={[{ label: "Cargo adicional", amount: "RD$20,000.00", modeLabel: "Cobrable" }, { label: "Marbete", amount: "RD$3,000.00", modeLabel: "Informativo" }]}
      total={920000}
      notes="Precio incluye ITBIS; el cargo adicional se suma una sola vez."
      taxNote="Precio con ITBIS incluido; el desglose fiscal se emite en la factura."
      draftLabel={draftLabel}
    />));

    writeOnce("contrato-920000-borrador.pdf", contract);
    writeOnce("cuadre-920000-borrador.pdf", cuadre);
    expect(Buffer.from(contract.subarray(0, 4)).toString()).toBe("%PDF");
    expect(Buffer.from(cuadre.subarray(0, 4)).toString()).toBe("%PDF");
    expect(contract.length).toBeGreaterThan(1000);
    expect(cuadre.length).toBeGreaterThan(1000);
  });

  it("genera contrato y cuadre local de 900,000 sin cargos adicionales", async () => {
    mkdirSync(outputDir, { recursive: true });
    const contract = pdfBytes(await renderToBuffer(<ContractPdf
      dealer={dealer}
      orderNo="QA-LOCAL-900000"
      date="11 nov 2026"
      customer={{ fullName: customer.fullName, document: customer.document, address: customer.address }}
      vehicle={vehicle}
      price="RD$900,000.00"
      currency="DOP"
      downPayment="RD$900,000.00"
      bankFinanced="RD$0.00"
      term={0}
      rate={0}
      dealerFinanced="RD$0.00"
      dealerTerm={0}
      dealerRate={0}
      fees={[]}
      nonChargeableFees={[]}
      financingInstitution={null}
      salesperson="Vendedor QA"
      total="RD$900,000.00"
      taxNote="Precio con ITBIS incluido; sin cargos adicionales."
      draftLabel={draftLabel}
    />));
    const cuadre = pdfBytes(await renderToBuffer(<CuadrePdf
      dealer={dealer}
      orderNo="QA-LOCAL-900000"
      date="11 nov 2026"
      customer={{ fullName: customer.fullName, document: customer.document }}
      vehicle={vehicle}
      currency="DOP"
      price={900000}
      downPayment={900000}
      bankFinanced={0}
      dealerFinanced={0}
      fees={[]}
      total={900000}
      notes="Compra local sin cargos automáticos; precio con ITBIS incluido."
      taxNote="Precio con ITBIS incluido; sin cargos adicionales."
      draftLabel={draftLabel}
    />));

    writeOnce("contrato-local-900000-borrador.pdf", contract);
    writeOnce("cuadre-local-900000-borrador.pdf", cuadre);
    expect(Buffer.from(contract.subarray(0, 4)).toString()).toBe("%PDF");
    expect(Buffer.from(cuadre.subarray(0, 4)).toString()).toBe("%PDF");
  });

  it("genera constancia de recepción sintética", async () => {
    mkdirSync(outputDir, { recursive: true });
    const receipt = pdfBytes(await renderToBuffer(<ReceiptPdf
      dealer={dealer}
      orderNo="QA-REC-001"
      date="11 nov 2026"
      customer={customer}
      vehicle={vehicle}
      salesperson="Vendedor QA"
      notes="Recepción sintética para QA; no representa una entrega real."
      draftLabel={draftLabel}
    />));
    writeOnce("recepcion-borrador.pdf", receipt);
    expect(Buffer.from(receipt.subarray(0, 4)).toString()).toBe("%PDF");
    expect(receipt.length).toBeGreaterThan(1000);
  });
});
