import * as XLSX from "xlsx";
import type { TemplateType, TemplateFormat } from "./types";
import {
  INVENTORY_COLUMNS,
  CUSTOMER_COLUMNS,
  INVENTORY_SAMPLE_ROWS,
  CUSTOMER_SAMPLE_ROWS
} from "./template-definitions";

export function generateTemplateWorkbook(type: TemplateType): XLSX.WorkBook {
  const columns = type === "inventory" ? INVENTORY_COLUMNS : CUSTOMER_COLUMNS;
  const samples = type === "inventory" ? INVENTORY_SAMPLE_ROWS : CUSTOMER_SAMPLE_ROWS;

  const dataRows = samples.map((sample) => {
    const rowObj: Record<string, string | number | boolean | null> = {};
    columns.forEach((col) => {
      const val = (sample as Record<string, unknown>)[col.key];
      if (col.type === "boolean") {
        rowObj[col.header] = val ? "Empresa" : "Persona";
      } else {
        rowObj[col.header] = (val as string | number | boolean | null) ?? "";
      }
    });
    return rowObj;
  });

  const wsData = XLSX.utils.json_to_sheet(dataRows, {
    header: columns.map((c) => c.header)
  });

  // Set column widths
  wsData["!cols"] = columns.map((col) => ({
    wch: Math.max(col.header.length + 4, 18)
  }));

  const instructionsRows = columns.map((col) => ({
    "Columna": col.header,
    "Obligatorio": col.required ? "SÍ (Requerido)" : "Opcional",
    "Tipo de Dato": col.type.toUpperCase(),
    "Valores Permitidos": col.allowedValues?.join(", ") || "Texto / Número libre",
    "Ejemplo": String(col.example),
    "Descripción y Directrices": col.description
  }));

  const wsInstructions = XLSX.utils.json_to_sheet(instructionsRows, {
    header: ["Columna", "Obligatorio", "Tipo de Dato", "Valores Permitidos", "Ejemplo", "Descripción y Directrices"]
  });

  wsInstructions["!cols"] = [
    { wch: 26 },
    { wch: 18 },
    { wch: 15 },
    { wch: 30 },
    { wch: 25 },
    { wch: 60 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsData, "Plantilla");
  XLSX.utils.book_append_sheet(wb, wsInstructions, "Guía de Llenado");

  return wb;
}

export function generateTemplateFile(type: TemplateType, format: TemplateFormat): { buffer: Uint8Array | string; filename: string; mimeType: string } {
  const wb = generateTemplateWorkbook(type);
  const typeName = type === "inventory" ? "inventario-vehiculos" : "clientes-contactos";

  if (format === "csv") {
    const ws = wb.Sheets["Plantilla"] ?? Object.values(wb.Sheets)[0] ?? XLSX.utils.aoa_to_sheet([]);
    const csvContent = XLSX.utils.sheet_to_csv(ws, { FS: "," });
    return {
      buffer: "\uFEFF" + csvContent, // Include UTF-8 BOM for Excel compatibility
      filename: `plantilla-${typeName}.csv`,
      mimeType: "text/csv;charset=utf-8;"
    };
  }

  const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return {
    buffer: new Uint8Array(wbout),
    filename: `plantilla-${typeName}.xlsx`,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  };
}

export function exportDataToBuffer<T extends Record<string, unknown>>(
  type: TemplateType,
  rows: T[],
  format: TemplateFormat
): { buffer: Uint8Array | string; filename: string; mimeType: string } {
  const columns = type === "inventory" ? INVENTORY_COLUMNS : CUSTOMER_COLUMNS;
  const dateStr = new Date().toISOString().slice(0, 10);
  const typeName = type === "inventory" ? "inventario" : "clientes";

  const formattedRows = rows.map((row) => {
    const rowObj: Record<string, unknown> = {};
    columns.forEach((col) => {
      let val = row[col.key];
      if (col.key === "is_company") {
        val = val ? "Empresa" : "Persona";
      } else if (val === null || val === undefined) {
        val = "";
      }
      rowObj[col.header] = val;
    });
    return rowObj;
  });

  const ws = XLSX.utils.json_to_sheet(formattedRows, {
    header: columns.map((c) => c.header)
  });

  ws["!cols"] = columns.map((col) => ({
    wch: Math.max(col.header.length + 4, 18)
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, type === "inventory" ? "Vehiculos" : "Clientes");

  if (format === "csv") {
    const csvContent = XLSX.utils.sheet_to_csv(ws, { FS: "," });
    return {
      buffer: "\uFEFF" + csvContent,
      filename: `autiva-${typeName}-${dateStr}.csv`,
      mimeType: "text/csv;charset=utf-8;"
    };
  }

  const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return {
    buffer: new Uint8Array(wbout),
    filename: `autiva-${typeName}-${dateStr}.xlsx`,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  };
}

export function triggerDownload(content: Uint8Array | string, filename: string, mimeType: string): void {
  if (typeof window === "undefined") return;

  const blob = typeof content === "string" 
    ? new Blob([content], { type: mimeType })
    : new Blob([content as unknown as BlobPart], { type: mimeType });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
