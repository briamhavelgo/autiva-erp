import { describe, expect, it } from "vitest";
import { parseAccountingCatalogCsv } from "@/lib/accounting-catalog-import";

const HEADER = "Identificador,Nombre,Grupo,Nivel,Tipo,Categoría,Cuenta Padre";

function csv(...rows: string[]) {
  return [HEADER, ...rows].join("\r\n");
}

describe("parseAccountingCatalogCsv", () => {
  it("parsea el catálogo Citrus con comas y comillas escapadas", () => {
    const result = parseAccountingCatalogCsv(
      csv(
        "1,Activo,Activo,1,General,Control,",
        "1.1,Caja y bancos,Activo,2,General,Control,1",
        '1.1.01,"Caja, moneda nacional",Activo,3,Detalle,Auxiliar,1.1',
        '1.1.02,"Banco ""Popular"", cuenta corriente",Activo,3,Detalle,Auxiliar,1.1'
      )
    );

    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[2]).toMatchObject({
      identifier: "1.1.01",
      name: "Caja, moneda nacional",
      group_key: "asset",
      level: 3,
      category: "auxiliar",
      is_postable: true,
      parent_identifier: "1.1"
    });
    expect(result.rows[3]?.name).toBe('Banco "Popular", cuenta corriente');
  });

  it("mapea los grupos, el tipo General/Detalle y la categoría", () => {
    const groups: Array<[string, string]> = [
      ["Activo", "asset"],
      ["Pasivo", "liability"],
      ["Patrimonio", "equity"],
      ["Ingresos", "income"],
      ["Gastos", "expense"],
      ["Cuentas de orden", "order"]
    ];
    const result = parseAccountingCatalogCsv(
      csv(
        ...groups.map(([label], index) => `${index + 1},Cuenta ${label},${label},1,General,Control,`),
        "7,Detalle,Activo,1,Detalle,Auxiliar,"
      ),
      []
    );

    expect(result.errors).toEqual([]);
    expect(result.rows.map((row) => row.group_key)).toEqual([
      "asset",
      "liability",
      "equity",
      "income",
      "expense",
      "order",
      "asset"
    ]);
    expect(result.rows.slice(0, 6).every((row) => row.is_postable === false)).toBe(true);
    expect(result.rows[6]).toMatchObject({ is_postable: true, category: "auxiliar" });
    expect(result.rows.slice(0, 6).every((row) => row.category === "control")).toBe(true);
  });

  it("rechaza el archivo completo si faltan columnas requeridas", () => {
    const result = parseAccountingCatalogCsv("Identificador,Nombre,Grupo\n1,Activo,Activo");

    expect(result.rows).toEqual([]);
    expect(result.errors[0]?.message).toMatch(/Faltan columnas requeridas/i);
    expect(result.errors[0]?.message).toMatch(/Nivel/i);
    expect(result.errors[0]?.message).toMatch(/Cuenta Padre/i);
  });

  it("acepta encabezados en otro orden y columnas adicionales", () => {
    const result = parseAccountingCatalogCsv(
      [
        "Nombre,Identificador,Categoría,Tipo,Nivel,Grupo,Cuenta Padre,Extra",
        "Activo,1,Control,General,1,Activo,,ignorado"
      ].join("\n")
    );

    expect(result.errors).toEqual([]);
    expect(result.rows[0]).toMatchObject({ identifier: "1", group_key: "asset", category: "control" });
  });

  it("reporta por fila grupo, tipo, categoría y nivel inválidos", () => {
    const result = parseAccountingCatalogCsv(
      csv(
        "1,Activo,Inversiones,1,General,Control,",
        "2,Pasivo,Pasivo,1,Resumen,Control,",
        "3,Patrimonio,Patrimonio,1,General,Mixta,",
        "4,Ingresos,Ingresos,0,General,Control,",
        "5,Gastos,Gastos,1,General,Control,"
      )
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.identifier).toBe("5");
    expect(result.errors).toHaveLength(4);
    expect(result.errors.map((error) => error.line)).toEqual([2, 3, 4, 5]);
    expect(result.errors[0]?.message).toMatch(/Grupo inválido/i);
    expect(result.errors[1]?.message).toMatch(/Tipo inválido/i);
    expect(result.errors[2]?.message).toMatch(/Categoría inválida/i);
    expect(result.errors[3]?.message).toMatch(/Nivel inválido/i);
  });

  it("rechaza identificadores duplicados dentro del archivo", () => {
    const result = parseAccountingCatalogCsv(
      csv(
        "1,Activo,Activo,1,General,Control,",
        "1,Activo repetido,Activo,1,General,Control,"
      )
    );

    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.line).toBe(3);
    expect(result.errors[0]?.message).toMatch(/Identificador duplicado/i);
    expect(result.errors[0]?.message).toMatch(/línea 2/i);
  });

  it("valida la jerarquía y el nivel coherente con el padre", () => {
    const result = parseAccountingCatalogCsv(
      csv(
        "1,Activo,Activo,1,General,Control,",
        "1.1,Caja,Activo,3,General,Control,1",
        "1.2,Caja,Activo,1,General,Control,1",
        "1.3,Caja,Activo,2,General,Control,",
        "1.4,Caja,Activo,2,General,Control,9"
      )
    );

    expect(result.errors).toHaveLength(4);
    expect(result.errors[0]?.message).toMatch(/nivel 3 .*no coincide/i);
    expect(result.errors[1]?.message).toMatch(/nivel 1 .*cuenta padre/i);
    expect(result.errors[2]?.message).toMatch(/requiere cuenta padre/i);
    expect(result.errors[3]?.message).toMatch(/Cuenta padre no encontrada/i);
  });

  it("usa las cuentas existentes como padres y rechaza códigos ya creados", () => {
    const existing = [
      { code: "1100", level: 2 },
      { code: "2000", level: 1 }
    ];
    const result = parseAccountingCatalogCsv(
      csv(
        "1100.01,Caja chica,Activo,3,Detalle,Auxiliar,1100",
        "1100,Caja duplicada,Activo,2,General,Control,"
      ),
      existing
    );

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.line).toBe(3);
    expect(result.errors[0]?.message).toMatch(/ya existe/i);
    expect(result.rows[0]).toMatchObject({ identifier: "1100.01", level: 3 });
  });

  it("rechaza una cuenta cuyo grupo no coincide con el de su padre del archivo", () => {
    const result = parseAccountingCatalogCsv(
      csv(
        "1,Activo,Activo,1,General,Control,",
        "1.1,Caja,Activo,2,General,Control,1",
        "1.2,Ingreso mal ubicado,Ingresos,2,General,Control,1",
        "1.2.01,Hija correcta de la mal ubicada,Ingresos,3,Detalle,Auxiliar,1.2"
      )
    );

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.line).toBe(4);
    expect(result.errors[0]?.message).toMatch(/grupo Ingreso de 1\.2 no coincide con el grupo Activo de su cuenta padre 1/i);
  });

  it("compara el grupo contra las cuentas existentes y respeta las cuentas de orden", () => {
    const existing = [
      { code: "1100", level: 2, group_key: "asset" },
      { code: "9000", level: 1, group_key: "order" },
      { code: "legacy", level: 1 }
    ];
    const result = parseAccountingCatalogCsv(
      csv(
        "1100.01,Gasto bajo un activo,Gastos,3,Detalle,Auxiliar,1100",
        "9000.01,Orden bajo orden,Cuentas de orden,2,Detalle,Auxiliar,9000",
        "9000.02,Activo bajo orden,Activo,2,Detalle,Auxiliar,9000",
        "legacy.01,Padre sin grupo conocido,Activo,2,Detalle,Auxiliar,legacy"
      ),
      existing
    );

    expect(result.errors.map((error) => error.line)).toEqual([2, 4]);
    expect(result.errors[0]?.message).toMatch(/grupo Gasto de 1100\.01 .* grupo Activo/i);
    expect(result.errors[1]?.message).toMatch(/grupo Activo de 9000\.02 .* grupo Cuenta de orden/i);
  });

  it("no acepta una cuenta como su propio padre", () => {
    const result = parseAccountingCatalogCsv(csv("1,Activo,Activo,2,General,Control,1"));

    expect(result.errors[0]?.message).toMatch(/propio padre/i);
  });
});
