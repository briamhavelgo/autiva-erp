import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DgiiNcfSequences } from "@/components/dgii-ncf-sequences";
import type { NcfSequenceSummary } from "@/lib/dgii-ncf-sequence";

const summary: NcfSequenceSummary = {
  types: [
    {
      type: "E31",
      electronic: true,
      first: "E310000000001",
      last: "E310000000001",
      count: 1,
      missing: 0,
      gaps: [],
      gapsTruncated: false,
      duplicates: 0
    },
    {
      type: "B01",
      electronic: false,
      issuer: "132000005",
      first: "B0100000001",
      last: "B0100000001",
      count: 1,
      missing: 0,
      gaps: [],
      gapsTruncated: false,
      duplicates: 0
    }
  ],
  malformed: []
};

describe("DgiiNcfSequences", () => {
  it("avisa que el e-CF no entra al TXT por defecto (607/608)", () => {
    const html = renderToStaticMarkup(<DgiiNcfSequences sequences={summary} showGaps gapsNote="nota" />);
    expect(html).toContain("e-CF: no entra al TXT");
  });

  it("no dice «no entra al TXT» cuando el reporte incluye e-CF aceptados (606)", () => {
    const html = renderToStaticMarkup(<DgiiNcfSequences sequences={summary} showGaps gapsNote="nota" ecfExcluded={false} />);
    expect(html).not.toContain("no entra al TXT");
    expect(html).toContain("E31");
  });

  it("muestra el emisor cuando las secuencias vienen agrupadas por proveedor", () => {
    const html = renderToStaticMarkup(<DgiiNcfSequences sequences={summary} showGaps gapsNote="nota" ecfExcluded={false} />);
    expect(html).toContain("Emisor");
    expect(html).toContain("132000005");
  });
});
