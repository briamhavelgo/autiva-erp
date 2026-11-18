import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  generateSaleDocumentArtifact,
  type ArtifactRecord,
  type ArtifactStore,
  type TemplateRecord,
  type TemplateVersionRecord
} from "@/lib/sale-document-artifacts";

const dealerId = "d9444444-4444-4444-8444-444444444441";
const orderId = "f7444444-4444-4444-8444-444444444442";
const versionId = "a7444444-4444-4444-8444-444444444443";
const requestId = "b7444444-4444-4444-8444-444444444444";
const actorId = "c7444444-4444-4444-8444-444444444445";

function version(overrides: Partial<TemplateVersionRecord> = {}): TemplateVersionRecord {
  return {
    id: versionId,
    template_id: "e7444444-4444-4444-8444-444444444446",
    version_no: 1,
    status: "approved",
    effective_from: "2026-01-01",
    variables: {},
    ...overrides
  };
}

function template(overrides: Partial<TemplateRecord> = {}): TemplateRecord {
  return { code: "contrato_venta_vehiculo", status: "active", ...overrides };
}

function artifact(overrides: Partial<ArtifactRecord> = {}): ArtifactRecord {
  return {
    id: "f7444444-4444-4444-8444-444444444447",
    dealer_id: dealerId,
    sale_order_id: orderId,
    document_code: "contrato_venta_vehiculo",
    version_no: 1,
    request_id: requestId,
    file_path: `${dealerId}/generated/${orderId}/contrato_venta_vehiculo/${requestId}.pdf`,
    file_name: "contrato.pdf",
    mime: "application/pdf",
    size: 12,
    sha256: "a".repeat(64),
    snapshot: {},
    generated_at: "2026-11-11T00:00:00.000Z",
    ...overrides
  };
}

function store(overrides: Partial<ArtifactStore> = {}): ArtifactStore {
  return {
    getTemplateVersion: vi.fn().mockResolvedValue(version()),
    getTemplate: vi.fn().mockResolvedValue(template()),
    findApprovedTemplateVersion: vi.fn().mockResolvedValue(version()),
    findArtifactByRequest: vi.fn().mockResolvedValue(null),
    findLatestArtifact: vi.fn().mockResolvedValue(null),
    downloadArtifact: vi.fn().mockResolvedValue(bytes),
    uploadArtifact: vi.fn().mockResolvedValue(undefined),
    createArtifact: vi.fn().mockResolvedValue(artifact()),
    ...overrides
  };
}

const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 10, 10, 10]);
const expectedHash = createHash("sha256").update(bytes).digest("hex");

describe("sale document artifacts", () => {
  it("rechaza una versión de plantilla no aprobada antes de renderizar", async () => {
    const dependencies = store({ getTemplateVersion: vi.fn().mockResolvedValue(version({ status: "draft" })) });
    const render = vi.fn().mockResolvedValue(bytes);

    await expect(generateSaleDocumentArtifact({
      store: dependencies,
      dealerId,
      actorId,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: versionId,
      requestId,
      data: { vin: "VIN-1" },
      requiredVariables: ["vin"],
      render,
      now: new Date("2026-11-11T12:00:00.000Z")
    })).rejects.toThrow("La plantilla debe estar aprobada y vigente");
    expect(render).not.toHaveBeenCalled();
  });

  it("rechaza variables requeridas ausentes o vacías", async () => {
    const dependencies = store();

    await expect(generateSaleDocumentArtifact({
      store: dependencies,
      dealerId,
      actorId,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: versionId,
      requestId,
      data: { vin: "  " },
      requiredVariables: ["vin", "customer_name"],
      render: vi.fn().mockResolvedValue(bytes),
      now: new Date("2026-11-11T12:00:00.000Z")
    })).rejects.toThrow("Faltan variables requeridas: vin, customer_name");
    expect(dependencies.uploadArtifact).not.toHaveBeenCalled();
  });

  it("almacena los bytes exactos, su hash y el snapshot de la generación", async () => {
    const dependencies = store();
    const data = { vin: "VIN-1", customer_name: "Cliente", sale_price: 900000 };

    const result = await generateSaleDocumentArtifact({
      store: dependencies,
      dealerId,
      actorId,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: versionId,
      requestId,
      data,
      requiredVariables: ["vin", "customer_name"],
      render: vi.fn().mockResolvedValue(bytes),
      now: new Date("2026-11-11T12:00:00.000Z")
    });

    expect(result.id).toBe("f7444444-4444-4444-8444-444444444447");
    expect(dependencies.uploadArtifact).toHaveBeenCalledWith(
      `${dealerId}/generated/${orderId}/contrato_venta_vehiculo/${requestId}.pdf`,
      bytes,
      "application/pdf"
    );
    expect(dependencies.createArtifact).toHaveBeenCalledWith(expect.objectContaining({
      dealer_id: dealerId,
      sale_order_id: orderId,
      document_code: "contrato_venta_vehiculo",
      template_version_id: versionId,
      request_id: requestId,
      file_path: `${dealerId}/generated/${orderId}/contrato_venta_vehiculo/${requestId}.pdf`,
      size: bytes.length,
      sha256: expectedHash,
      snapshot: data,
      generated_by: actorId
    }));
  });

  it("reintenta por la misma solicitud sin volver a renderizar ni crear otra versión", async () => {
    const existing = artifact({ version_no: 4 });
    const dependencies = store({ findArtifactByRequest: vi.fn().mockResolvedValue(existing) });
    const render = vi.fn().mockResolvedValue(bytes);

    const result = await generateSaleDocumentArtifact({
      store: dependencies,
      dealerId,
      actorId,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: versionId,
      requestId,
      data: { vin: "VIN-CAMBIADO" },
      requiredVariables: ["vin"],
      render,
      now: new Date("2026-11-11T12:00:00.000Z")
    });

    expect(result).toEqual(existing);
    expect(render).not.toHaveBeenCalled();
    expect(dependencies.uploadArtifact).not.toHaveBeenCalled();
    expect(dependencies.createArtifact).not.toHaveBeenCalled();
  });

  it("no informa éxito si falla el almacenamiento del artefacto", async () => {
    const dependencies = store({ uploadArtifact: vi.fn().mockRejectedValue(new Error("storage unavailable")) });

    await expect(generateSaleDocumentArtifact({
      store: dependencies,
      dealerId,
      actorId,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: versionId,
      requestId,
      data: { vin: "VIN-1" },
      requiredVariables: ["vin"],
      render: vi.fn().mockResolvedValue(bytes),
      now: new Date("2026-11-11T12:00:00.000Z")
    })).rejects.toThrow("No se pudo almacenar el documento generado");
    expect(dependencies.createArtifact).not.toHaveBeenCalled();
  });
});
