import { describe, expect, it } from "vitest";
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { WithholdingCertificatePdf } from "../src/lib/withholding-certificate-pdf";

describe("withholding certificate PDF", () => {
  it("renders a valid PDF document", async () => {
    const buffer = await renderToBuffer(
      <WithholdingCertificatePdf
        certificateNumber="RET-123456789ABC"
        generatedAt={new Date("2026-10-16T12:00:00.000Z")}
        dealer={{ name: "Autiva Demo", legalName: "Autiva Demo SRL", documentType: "rnc", document: "130862346", address: "Santo Domingo" }}
        supplier={{ name: "Proveedor Demo", documentType: 1, document: "101672919" }}
        ncf="B0100000001"
        paidAt="2026-10-15"
        currency="DOP"
        exchangeRate={1}
        amountPaid={1000}
        itbisRetained={180}
        isrRetentionType={2}
        isrRetained={50}
      />
    );

    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
