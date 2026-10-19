import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Signature, validateXMLCertificate } from "dgii-ecf";
import {
  prepareRfceForSignedE32,
  hashRfceResponse,
  RfceEligibilityError,
  sendPreparedRfce,
  type PreparedRfce
} from "@/lib/rfce-transmission";

const fixtureRoot = join(process.cwd(), "node_modules", "dgii-ecf", "src");
const signedEcfFixture = readFileSync(
  join(fixtureRoot, "utils", "__tests__", "sample", "convertion", "signedECF32.xml"),
  "utf8"
);
const certificate = {
  key: readFileSync(join(fixtureRoot, "__tests__", "sample", "alice.key"), "utf8"),
  cert: readFileSync(join(fixtureRoot, "__tests__", "sample", "alice.crt"), "utf8")
};
const issuerRnc = "130862346";

function signedEcf(amount: string, type: "31" | "32" = "32"): string {
  const unsignedEcf = signedEcfFixture
    .replace(/<Signature[\s\S]*?<\/Signature>/, "")
    .replace("<TipoeCF>32</TipoeCF>", `<TipoeCF>${type}</TipoeCF>`)
    .replace("<RNCEmisor>RNCEmisor1</RNCEmisor>", `<RNCEmisor>${issuerRnc}</RNCEmisor>`)
    .replace("eNCF________1", `E${type}0000000001`)
    .replace("<MontoTotal>1</MontoTotal>", `<MontoTotal>${amount}</MontoTotal>`);
  return new Signature(certificate.key, certificate.cert).signXml(unsignedEcf, "ECF");
}

function eligibleE32(amount: string): string {
  return signedEcf(amount, "32");
}

function eligibleE31(amount: string): string {
  return signedEcf(amount, "31");
}

function preparedRfce(amount = "1000.00"): PreparedRfce {
  return prepareRfceForSignedE32({
    issuerRnc,
    signedEcfXml: eligibleE32(amount),
    certificate
  });
}

describe("prepareRfceForSignedE32", () => {
  it("calcula un SHA-256 estable para la respuesta DGII JSON", () => {
    const first = hashRfceResponse({ codigo: 1, datos: { z: "último", a: "primero" }, mensajes: ["uno", "dos"] });
    const reordered = hashRfceResponse({ mensajes: ["uno", "dos"], datos: { a: "primero", z: "último" }, codigo: 1 });

    expect(first).toBe(reordered);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it("genera exactamente un RFCE E32 firmado cuando el total DOP es menor de RD$250,000", () => {
    const result = prepareRfceForSignedE32({
      issuerRnc,
      signedEcfXml: eligibleE32("249999.99"),
      certificate
    });

    expect(result.signedRfceXml).toContain("<TipoeCF>32</TipoeCF>");
    expect(result.signedRfceXml).toContain("<eNCF>E320000000001</eNCF>");
    expect(result.signedRfceXml).toContain("<MontoTotal>249999.99</MontoTotal>");
    expect(result.signedRfceXml).toContain(`<CodigoSeguridadeCF>${result.securityCode}</CodigoSeguridadeCF>`);
    expect(result.issuerRnc).toBe(issuerRnc);
    expect(result.filename).toBe(`${issuerRnc}E320000000001.xml`);
    expect(result.securityCode).toMatch(/^.{6}$/);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.signedRfceXml.match(/<RFCE\b/g)).toHaveLength(1);
    expect(result.signedRfceXml).toContain("<Signature xmlns=\"http://www.w3.org/2000/09/xmldsig#\">");
    expect(validateXMLCertificate(result.signedRfceXml).isValid).toBe(true);
  });

  it("rechaza el umbral exacto de RD$250,000", () => {
    expect(() => prepareRfceForSignedE32({
      issuerRnc,
      signedEcfXml: eligibleE32("250000.00"),
      certificate
    })).toThrowError(RfceEligibilityError);
  });

  it("rechaza un e-CF que no sea E32", () => {
    expect(() => prepareRfceForSignedE32({
      issuerRnc,
      signedEcfXml: eligibleE31("1000.00"),
      certificate
    })).toThrowError(RfceEligibilityError);
  });

  it("rechaza XML alterado sin firma e-CF original", () => {
    const unsigned = eligibleE32("1000.00").replace(/<Signature[\s\S]*?<\/Signature>/, "");

    expect(() => prepareRfceForSignedE32({
      issuerRnc,
      signedEcfXml: unsigned,
      certificate
    })).toThrowError(RfceEligibilityError);
  });

  it("rechaza XML malformado o alterado después de firmarlo", () => {
    expect(() => prepareRfceForSignedE32({
      issuerRnc,
      signedEcfXml: "<ECF><SignatureValue>invalid",
      certificate
    })).toThrowError(RfceEligibilityError);

    const tampered = eligibleE32("1000.00").replace("<MontoTotal>1000.00</MontoTotal>", "<MontoTotal>900.00</MontoTotal>");
    expect(() => prepareRfceForSignedE32({ issuerRnc, signedEcfXml: tampered, certificate }))
      .toThrowError(RfceEligibilityError);
  });

  it("rechaza un RNC del emisor distinto al que figura en el E32 firmado", () => {
    expect(() => prepareRfceForSignedE32({
      issuerRnc: "101672919",
      signedEcfXml: eligibleE32("1000.00"),
      certificate
    })).toThrowError(RfceEligibilityError);
  });

  it("solo declara aceptación con respuesta DGII explícita y correspondiente al e-NCF", async () => {
    let sentXml = "";
    let sentFilename = "";
    const client = {
      authenticate: async () => undefined,
      sendSummary: async (xml: string, filename: string) => {
        sentXml = xml;
        sentFilename = filename;
        return {
          codigo: 1,
          estado: "Aceptado",
          encf: "E320000000001",
          secuenciaUtilizada: true
        };
      }
    };
    const prepared = preparedRfce();

    const result = await sendPreparedRfce({ prepared, certificate, environment: "test", client });

    expect(result.status).toBe("accepted");
    expect(sentXml).toBe(prepared.signedRfceXml);
    expect(sentFilename).toBe(prepared.filename);
  });

  it("trata una respuesta exitosa de transporte pero inválida o atrasada como desconocida", async () => {
    const prepared = preparedRfce();
    const client = {
      authenticate: async () => undefined,
      sendSummary: async () => ({
        codigo: 1,
        estado: "Aceptado",
        encf: "E320000000099",
        secuenciaUtilizada: true
      })
    };

    const result = await sendPreparedRfce({ prepared, certificate, environment: "test", client });

    expect(result.status).toBe("unknown");
    if (result.status === "unknown") {
      expect(result.error).toMatch(/no corresponde/i);
      expect(result.receivedResponse).toEqual({
        codigo: 1,
        estado: "Aceptado",
        encf: "E320000000099",
        secuenciaUtilizada: true
      });
    }
  });

  it("trata respuesta incompleta y fallo de transporte como estado desconocido", async () => {
    const prepared = preparedRfce();
    const malformedResponse = await sendPreparedRfce({
      prepared,
      certificate,
      environment: "test",
      client: { authenticate: async () => undefined, sendSummary: async () => ({ ok: true }) }
    });
    const transportFailure = await sendPreparedRfce({
      prepared,
      certificate,
      environment: "test",
      client: {
        authenticate: async () => undefined,
        sendSummary: async () => { throw new Error("request failed"); }
      }
    });

    expect(malformedResponse.status).toBe("unknown");
    expect(transportFailure.status).toBe("unknown");
    if (malformedResponse.status === "unknown") {
      expect(malformedResponse.receivedResponse).toEqual({ ok: true });
    }
    if (transportFailure.status === "unknown") {
      expect(transportFailure).not.toHaveProperty("receivedResponse");
    }
  });

  it("no transmite XML firmado alterado ni cuenta como aceptado", async () => {
    const prepared = preparedRfce();
    let sendCount = 0;
    const result = await sendPreparedRfce({
      prepared: { ...prepared, sha256: "0".repeat(64) },
      certificate,
      environment: "test",
      client: {
        authenticate: async () => undefined,
        sendSummary: async () => {
          sendCount += 1;
          return { codigo: 1, estado: "Aceptado", encf: prepared.encf, secuenciaUtilizada: true };
        }
      }
    });

    expect(result.status).toBe("not_sent");
    expect(sendCount).toBe(0);
  });

  it("no transmite si la autenticación falla", async () => {
    const prepared = preparedRfce();
    let sendCount = 0;
    const result = await sendPreparedRfce({
      prepared,
      certificate,
      environment: "test",
      client: {
        authenticate: async () => { throw new Error("auth failed"); },
        sendSummary: async () => {
          sendCount += 1;
          return undefined;
        }
      }
    });

    expect(result.status).toBe("not_sent");
    expect(sendCount).toBe(0);
  });
});
