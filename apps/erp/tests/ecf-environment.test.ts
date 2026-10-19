import { describe, expect, it } from "vitest";
import { resolveEcfEnvironment } from "@/lib/ecf-environment";

describe("resolveEcfEnvironment", () => {
  it("defaults to test outside production", () => {
    expect(resolveEcfEnvironment({ raw: undefined, nodeEnv: "development" })).toBe("test");
    expect(resolveEcfEnvironment({ raw: "", nodeEnv: "test" })).toBe("test");
  });

  it("accepts the supported aliases", () => {
    expect(resolveEcfEnvironment({ raw: "test", nodeEnv: "production" })).toBe("test");
    expect(resolveEcfEnvironment({ raw: "certecf", nodeEnv: "production" })).toBe("cert");
    expect(resolveEcfEnvironment({ raw: "production", nodeEnv: "production" })).toBe("prod");
  });

  it("fails closed in production when missing or invalid", () => {
    expect(() => resolveEcfEnvironment({ raw: undefined, nodeEnv: "production" })).toThrow(/obligatorio/);
    expect(() => resolveEcfEnvironment({ raw: "qa", nodeEnv: "production" })).toThrow(/inválido/);
    expect(() => resolveEcfEnvironment({ raw: "qa", nodeEnv: "development" })).toThrow(/inválido/);
  });
});
