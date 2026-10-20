export type EcfEnvironmentName = "test" | "cert" | "prod";

/**
 * DGII environment is infrastructure configuration, never a UI toggle.
 * Missing or unknown values must fail closed in production; local/dev may
 * default to TesteCF so developers can run without credentials.
 */
export function resolveEcfEnvironment(input: {
  raw: string | undefined;
  nodeEnv: string | undefined;
}): EcfEnvironmentName {
  const raw = input.raw?.trim().toLowerCase();
  if (!raw) {
    if (input.nodeEnv === "production") {
      throw new Error("ECF_ENV es obligatorio en producción. Valores permitidos: test, cert, prod.");
    }
    return "test";
  }
  if (raw === "prod" || raw === "production") return "prod";
  if (raw === "cert" || raw === "certecf") return "cert";
  if (raw === "test" || raw === "dev") return "test";
  throw new Error(`ECF_ENV inválido: ${raw}. Valores permitidos: test, cert, prod.`);
}
