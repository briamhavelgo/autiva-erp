export type CsvValue = string | number | null | undefined;

export function csvCell(value: CsvValue, formulaPrefix = /^\s*[=+\-@]/): string {
  const text = value == null ? "" : String(value);
  const safe = typeof value === "string" && formulaPrefix.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function csvRows(rows: readonly (readonly CsvValue[])[], formulaPrefix?: RegExp): string {
  return rows.map((line) => line.map((value) => csvCell(value, formulaPrefix)).join(",")).join("\r\n");
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return csvRows([header, ...rows]);
}
