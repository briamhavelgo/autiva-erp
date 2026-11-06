import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { P12Reader } from "dgii-ecf";

const require = createRequire(import.meta.url);
const forge = createRequire(require.resolve("dgii-ecf"))("node-forge");
const passphrase = "test-only-passphrase";

function createTestCertificateBase64() {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 1024 });
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keys.publicKey;
  certificate.serialNumber = "01";
  certificate.validity.notBefore = new Date("2020-01-01T00:00:00Z");
  certificate.validity.notAfter = new Date("2030-01-01T00:00:00Z");
  certificate.setSubject([{ name: "commonName", value: "Autiva Test Certificate" }]);
  certificate.setIssuer(certificate.subject.attributes);
  certificate.sign(keys.privateKey, forge.md.sha256.create());

  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, certificate, passphrase, { algorithm: "3des" });
  return forge.util.encode64(forge.asn1.toDer(p12).getBytes());
}

describe("e-CF PKCS#12 reader", () => {
  it("reads certificate metadata and key material from a generated test-only P12", () => {
    const reader = new P12Reader(passphrase);
    const certificate = createTestCertificateBase64();

    const metadata = reader.getCertificateInfoFromBase64(certificate);
    const keys = reader.getKeyFromStringBase64(certificate);

    expect(metadata.subject).toContain("Autiva Test Certificate");
    expect(metadata.validTo).toBeInstanceOf(Date);
    expect(keys.key).toContain("PRIVATE KEY");
    expect(keys.cert).toContain("BEGIN CERTIFICATE");
  });
});
