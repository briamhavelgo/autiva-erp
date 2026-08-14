"use client";

import { useState } from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from "@autiva/ui/components";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { TemplateType } from "@/lib/templates/types";
import { exportDataToBuffer, triggerDownload } from "@/lib/templates/excel-generator";

interface ExportDropdownProps<T extends Record<string, unknown>> {
  type: TemplateType;
  data: T[];
  label?: string;
  variant?: "outline" | "default" | "secondary";
  className?: string;
}

export function ExportDropdown<T extends Record<string, unknown>>({
  type,
  data,
  label = "Exportar",
  variant = "outline",
  className
}: ExportDropdownProps<T>) {
  const [exporting, setExporting] = useState(false);

  const handleExport = (format: "xlsx" | "csv") => {
    if (!data || data.length === 0) {
      toast.warning("No hay registros para exportar en este momento.");
      return;
    }

    setExporting(true);
    try {
      const { buffer, filename, mimeType } = exportDataToBuffer(type, data, format);
      triggerDownload(buffer, filename, mimeType);
      toast.success(`Archivo ${filename} exportado exitosamente (${data.length} registros).`);
    } catch (err) {
      toast.error(`Error al exportar los datos: ${err instanceof Error ? err.message : "Error desconocido"}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} className={className} disabled={exporting}>
          {exporting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Download className="h-4 w-4 mr-2" />}
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => handleExport("xlsx")} className="cursor-pointer">
          <FileSpreadsheet className="h-4 w-4 mr-2 text-emerald-600 dark:text-emerald-400" />
          <span>Exportar a Excel (.xlsx)</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => handleExport("csv")} className="cursor-pointer">
          <FileText className="h-4 w-4 mr-2 text-sky-600 dark:text-sky-400" />
          <span>Exportar a CSV (.csv)</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
