import { describe, expect, it } from "vitest";
import { buildAnecfUnsignedXml, classifyAnecfResponse } from "../src/lib/ecf-annulment-core";

describe("ANECF request builder", () => {
  it("builds a single-sequence request with the numeric e-CF type and Santo Domingo time", () => {
    const xml = buildAnecfUnsignedXml({
      issuerRnc: "1-01-23456-7",
      encf: "E310000000001",
      generatedAt: new Date("2026-10-27T16:30:00.000Z")
    });

    expect(xml).toContain("<TipoeCF>31</TipoeCF>");
    expect(xml).not.toContain("<TipoeCF>E31</TipoeCF>");
    expect(xml).toContain("<RncEmisor>101234567</RncEmisor>");
    expect(xml).toContain("<FechaHoraAnulacioneNCF>27-10-2026 12:30:00</FechaHoraAnulacioneNCF>");
    expect(xml).toContain("<SecuenciaeNCFDesde>E310000000001</SecuenciaeNCFDesde>");
    expect(xml).toContain("<SecuenciaeNCFHasta>E310000000001</SecuenciaeNCFHasta>");
    expect(xml).toContain("<CantidadeNCFAnulados>1</CantidadeNCFAnulados>");
  });

  it("accepts an 11-digit issuer identifier and an E32 sequence", () => {
    const xml = buildAnecfUnsignedXml({ issuerRnc: "001-1234567-8", encf: "E320000000001" });
    expect(xml).toContain("<TipoeCF>32</TipoeCF>");
    expect(xml).toContain("<RncEmisor>00112345678</RncEmisor>");
  });

  it("rejects unsupported issuer identifiers and e-CF types", () => {
    expect(() => buildAnecfUnsignedXml({ issuerRnc: "12345678", encf: "E310000000001" })).toThrow();
    expect(() => buildAnecfUnsignedXml({ issuerRnc: "101234567", encf: "E330000000001" })).toThrow();
  });
});

describe("ANECF response classification", () => {
  const accepted = {
    rnc: "101234567",
    codigo: "000",
    nombre: "OK",
    mensajes: ["Las secuencias fueron anuladas correctamente."]
  };

  it("accepts only a complete success response for the expected issuer", () => {
    expect(classifyAnecfResponse(accepted, "101234567").status).toBe("accepted");
  });

  it.each([
    { response: { ...accepted, rnc: "401234567" }, label: "wrong issuer" },
    { response: { ...accepted, codigo: "" }, label: "missing code" },
    { response: { ...accepted, mensajes: ["Las secuencias fueron anuladas correctamente. Con excepción de una secuencia."] }, label: "partial success" },
    { response: { ...accepted, mensajes: ["No fue posible anular las secuencias."] }, label: "rejection" },
    { response: null, label: "missing response" }
  ])("keeps $label in an uncertain state", ({ response }) => {
    expect(classifyAnecfResponse(response, "101234567").status).toBe("unknown");
  });
});
