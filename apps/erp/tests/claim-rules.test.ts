import { describe, expect, it } from "vitest";
import { CLAIM_PRIORITY_LABELS, CLAIM_RESPONSE_HOURS, CLAIM_URGENT_REASON_LABELS, CLAIM_URGENT_REASONS, canDecideWarranty, claimPriorityFor, claimResponseState } from "../src/lib/claims";
import { claimAttachmentPath, safeClaimFileName, validateClaimAttachment, validateClaimAttachmentMetadata } from "../src/lib/claim-attachments";

const NOW = new Date("2026-11-18T12:00:00.000Z");

describe("claimResponseState", () => {
  it("el plazo de respuesta es de 24 horas", () => {
    expect(CLAIM_RESPONSE_HOURS).toBe(24);
  });

  it("una reclamación abierta dentro del plazo muestra las horas que quedan", () => {
    expect(claimResponseState({ status: "open", due_at: "2026-11-19T06:00:00.000Z", first_response_at: null }, NOW)).toEqual({ kind: "on_time", hoursLeft: 18 });
  });

  it("una reclamación abierta pasado el plazo está atrasada", () => {
    expect(claimResponseState({ status: "open", due_at: "2026-11-18T08:30:00.000Z", first_response_at: null }, NOW)).toEqual({ kind: "overdue", hoursLate: 4 });
  });

  it("una reclamación ya respondida no se atrasa", () => {
    expect(claimResponseState({ status: "in_review", due_at: "2026-11-18T08:30:00.000Z", first_response_at: "2026-11-18T09:00:00.000Z" }, NOW)).toEqual({ kind: "responded" });
    expect(claimResponseState({ status: "closed", due_at: "2026-11-01T08:30:00.000Z", first_response_at: null }, NOW)).toEqual({ kind: "responded" });
  });

  it("las reclamaciones anteriores a la regla no tienen plazo", () => {
    expect(claimResponseState({ status: "open", due_at: null, first_response_at: null }, NOW)).toEqual({ kind: "no_deadline" });
  });

  it("las prioridades tienen su etiqueta", () => {
    expect(CLAIM_PRIORITY_LABELS).toEqual({ urgent: "Urgente", normal: "Normal", low: "Baja" });
  });
});

describe("adjuntos de una reclamación", () => {
  it("acepta PDF e imágenes de hasta 10 MB y rechaza lo demás", () => {
    expect(validateClaimAttachmentMetadata({ name: "foto.jpg", type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateClaimAttachmentMetadata({ name: "foto.jpg", type: "image/jpeg", size: 0 })).toContain("vacío");
    expect(validateClaimAttachmentMetadata({ name: "foto.jpg", type: "image/jpeg", size: 11 * 1024 * 1024 })).toContain("10 MB");
    expect(validateClaimAttachmentMetadata({ name: "virus.exe", type: "application/x-msdownload", size: 10 })).toContain("PDF");
    expect(validateClaimAttachmentMetadata({ name: " ", type: "image/png", size: 10 })).toContain("nombre");
  });

  it("verifica la firma real del archivo", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    expect(validateClaimAttachment({ name: "a.jpg", type: "image/jpeg", size: 4, bytes: jpeg })).toBeNull();
    expect(validateClaimAttachment({ name: "a.pdf", type: "application/pdf", size: 6, bytes: pdf })).toBeNull();
    expect(validateClaimAttachment({ name: "a.pdf", type: "application/pdf", size: 4, bytes: jpeg })).toContain("PDF");
    expect(validateClaimAttachment({ name: "a.png", type: "image/png", size: 4, bytes: jpeg })).toContain("PNG");
  });

  it("limpia el nombre y arma la ruta dentro de la carpeta del dealer y la reclamación", () => {
    expect(safeClaimFileName("Foto de la avería (1).jpg")).toBe("Foto_de_la_averia_1_.jpg");
    expect(safeClaimFileName("../../etc/passwd")).toBe("passwd");
    expect(claimAttachmentPath("dealer", "claim", "file", "Foto.jpg")).toBe("dealer/claim/file-Foto.jpg");
  });
});

describe("quién decide una garantía", () => {
  it("solo el dueño y el administrador (gerente general)", () => {
    expect(canDecideWarranty("owner")).toBe(true);
    expect(canDecideWarranty("admin")).toBe(true);
    for (const role of ["manager", "service", "sales", "viewer", "finance", null, undefined]) expect(canDecideWarranty(role)).toBe(false);
  });
});

describe("casos urgentes", () => {
  it("son cuatro y cada uno tiene su etiqueta", () => {
    expect(CLAIM_URGENT_REASONS.map((reason) => reason.value)).toEqual([
      "severe_mechanical_failure", "immobilized_vehicle", "brake_or_steering_failure", "document_error"
    ]);
    expect(CLAIM_URGENT_REASON_LABELS.document_error).toBe("Documentos con error");
    expect(CLAIM_URGENT_REASON_LABELS.immobilized_vehicle).toBe("Vehículo inmovilizado");
  });

  it("un motivo de urgencia fuerza la prioridad urgente; sin motivo se respeta la elegida", () => {
    expect(claimPriorityFor("normal", "immobilized_vehicle")).toBe("urgent");
    expect(claimPriorityFor("low", "document_error")).toBe("urgent");
    expect(claimPriorityFor("low", null)).toBe("low");
    expect(claimPriorityFor("normal", undefined)).toBe("normal");
  });
});
