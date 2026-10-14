/**
 * Spike Fase 0 (plan 20261014-80eb): valida `dgii-ecf` en Node 24 server-side.
 *
 * Uso: pnpm --filter @autiva/erp exec tsx scripts/ecf-spike.ts
 *
 * Genera un .p12 self-signed efímero (NO el certificado real DigiFirma) para
 * validar el pipeline local: lectura base64 → JSON→XML → firma → código 6
 * dígitos → QR → validación de certificado. La autenticación real contra
 * TesteCF se intenta, pero con cert self-signed la DGII debe rechazarla
 * (cualquier rechazo distinto de error de red se considera éxito del flujo).
 */
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ECF,
  ENVIRONMENT,
  P12Reader,
  Signature,
  Transformer,
  generateEcfQRCodeURL,
  getCodeSixDigitfromSignature,
  getCurrentFormattedDateTime,
  validateXMLCertificate,
} from "dgii-ecf";

const PASSPHRASE = "spike-test";
let failures = 0;

function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

// node-forge vive encapsulado en la store de pnpm como dependencia de dgii-ecf.
const requireDgii = createRequire(import.meta.url);
const requireForge = createRequire(requireDgii.resolve("dgii-ecf"));
const forge = requireForge("node-forge") as any;

// 1. Certificado de prueba → .p12 base64 (la ruta que vivirá en la DB)
const keys = forge.pki.rsa.generateKeyPair(2048);
const cert = forge.pki.createCertificate();
cert.publicKey = keys.publicKey;
cert.serialNumber = "01";
cert.validity.notBefore = new Date(Date.now() - 86_400_000);
cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);
const attrs = [
  { name: "commonName", value: "AUTIVA ECF SPIKE" },
  { name: "organizationName", value: "Autiva Test" },
  { name: "countryName", value: "DO" },
];
cert.setSubject(attrs);
cert.setIssuer(attrs);
cert.setExtensions([
  { name: "basicConstraints", cA: false },
  { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
  { name: "extKeyUsage", serverAuth: true },
]);
cert.sign(keys.privateKey, forge.md.sha256.create());
const p12B64 = forge.util.encode64(
  forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], PASSPHRASE)).getBytes()
) as string;
check("Generar .p12 de prueba", p12B64.length > 0, `${Math.round(p12B64.length / 1024)} KB base64`);

// 2. P12Reader — ruta base64 (la que se usará desde DB) y ruta archivo
const reader = new P12Reader(PASSPHRASE);
try {
  const info = reader.getCertificateInfoFromBase64(p12B64);
  check(
    "getCertificateInfoFromBase64",
    Boolean(info.subject) && info.validTo instanceof Date,
    `subject=${info.subject} | vence=${info.validTo.toISOString().slice(0, 10)}`
  );
} catch (e) {
  check("getCertificateInfoFromBase64", false, String((e as Error).message));
}

const tmpDir = mkdtempSync(path.join(tmpdir(), "ecf-spike-"));
let certs: { key?: string; cert?: string } = {};
try {
  const p12Path = path.join(tmpDir, "spike.p12");
  writeFileSync(p12Path, Buffer.from(p12B64, "base64"));
  certs = reader.getKeyFromFile(p12Path);
  check("getKeyFromFile (.p12)", Boolean(certs.key && certs.cert));
  const fromB64 = reader.getKeyFromStringBase64(p12B64);
  check("getKeyFromStringBase64 (ruta DB)", Boolean(fromB64.key && fromB64.cert));
} catch (e) {
  check("P12Reader", false, String((e as Error).message));
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

if (!certs.key || !certs.cert) {
  console.error("\nSin certificado — no se puede continuar el spike.");
  process.exit(1);
}

// 3. JSON e-CF → XML → firma digital
const ecfJson = {
  ECF: {
    Encabezado: {
      Version: "1.0",
      IdDoc: {
        TipoeCF: "31",
        eNCF: "E310000000001",
        FechaVencimientoSecuencia: "31-12-2028",
        IndicadorEnvioDiferido: "0",
        IndicadorMontoGravado: "0",
        TipoIngresos: "05",
        TipoPago: "2",
        TotalPaginas: 1,
      },
      Emisor: {
        RNCEmisor: "130862346",
        RazonSocialEmisor: "AUTIVA SPIKE SRL",
        DireccionEmisor: "Santo Domingo",
        FechaEmision: "14-10-2026",
      },
      Comprador: {
        RNCComprador: "401506254",
        RazonSocialComprador: "CLIENTE PRUEBA",
      },
      Totales: {
        MontoGravadoTotal: 100,
        MontoGravadoI1: 100,
        MontoExento: 0,
        ITBIS1: 18,
        TotalITBIS: 18,
        TotalITBIS1: 18,
        MontoTotal: 118,
        MontoNoFacturable: 0,
      },
    },
    DetallesItems: {
      Item: {
        NumeroLinea: "1",
        IndicadorFacturacion: "1",
        NombreItem: "Vehículo de prueba",
        IndicadorBienoServicio: "1",
        CantidadItem: 1,
        UnidadMedida: "43",
        PrecioUnitarioItem: 100,
        DescuentoMonto: 0,
        MontoItem: 100,
      },
    },
    Paginacion: {
      Pagina: {
        PaginaNo: 1,
        NoLineaDesde: 1,
        NoLineaHasta: 1,
        SubtotalMontoGravadoPagina: 100,
        SubtotalMontoGravado1Pagina: 100,
        SubtotalExentoPagina: 0,
        SubtotalItbisPagina: 18,
        SubtotalItbis1Pagina: 18,
        MontoSubtotalPagina: 118,
        SubtotalMontoNoFacturablePagina: 0,
      },
    },
    FechaHoraFirma: getCurrentFormattedDateTime(),
  },
};

let signedXml = "";
try {
  const xml = new Transformer().json2xml(ecfJson);
  check("Transformer.json2xml", xml.includes("<ECF") && xml.includes("E310000000001"));
  signedXml = new Signature(certs.key, certs.cert).signXml(xml, "ECF");
  check("Signature.signXml", signedXml.includes("<Signature") && signedXml.includes("SignatureValue"));
} catch (e) {
  check("Transform + firma", false, String((e as Error).message));
}

// 4. Código de seguridad (6 dígitos) y QR
let code6 = "";
if (signedXml) {
  try {
    code6 = getCodeSixDigitfromSignature(signedXml) ?? "";
    check("Código seguridad (6 chars)", code6.length === 6, code6);
    if (code6 && !/^\d{6}$/.test(code6)) {
      console.log(`OBS  El código contiene no-dígitos (${code6}): verificar spec DGII en Fase 2`);
    }

    const qr = generateEcfQRCodeURL(
      "130862346", "401506254", "E310000000001", "118.00",
      "14-10-2026", getCurrentFormattedDateTime(), code6, ENVIRONMENT.DEV
    );
    check("generateEcfQRCodeURL", qr.startsWith("http"), qr.slice(0, 90));
  } catch (e) {
    check("Código + QR", false, String((e as Error).message));
  }

  // 5. Validación de firma/certificado (offline)
  try {
    const v = validateXMLCertificate(signedXml, { silent: true });
    check("validateXMLCertificate", v.isValid, v.error ?? "");
  } catch (e) {
    check("validateXMLCertificate", false, String((e as Error).message));
  }
}

// 6. authenticate() contra TesteCF (red). Con cert self-signed el rechazo de la
// DGII es esperado; solo un fallo de red es un problema real del spike.
async function main(): Promise<void> {
  const ecf = new ECF({ key: certs.key, cert: certs.cert }, ENVIRONMENT.DEV);
  try {
    const token = await withTimeout(ecf.authenticate(), 20_000);
    check("authenticate() TesteCF", Boolean(token?.token), token ? "token recibido (cert aceptado)" : "sin token");
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    const isNetwork = /ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|getaddrinfo|socket|timeout|network/i.test(msg);
    if (isNetwork) {
      check("authenticate() conectividad", false, `sin red hacia DGII: ${msg}`);
    } else {
      check("authenticate() flujo completo (rechazo DGII esperado con cert self-signed)", true, msg.slice(0, 180));
    }
  }

  console.log(failures === 0 ? "\nSPIKE OK" : `\nSPIKE CON ${failures} FALLO(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
