"use client";

import { useState, useRef } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  HelpTooltip,
  Switch,
  Label
} from "@autiva/ui/components";
import {
  UploadCloud,
  FileSpreadsheet,
  FileText,
  Download,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Info
} from "lucide-react";
import { toast } from "sonner";
import type {
  TemplateType,
  TemplateFormat,
  ParseResult
} from "@/lib/templates/types";
import { generateTemplateFile, triggerDownload } from "@/lib/templates/excel-generator";
import { parseSpreadsheetBuffer } from "@/lib/templates/excel-parser";

interface ImportWizardDialogProps {
  type: TemplateType;
  triggerButton?: React.ReactNode;
  onImportSuccess?: () => void;
  importAction: (formData: FormData) => Promise<{ error?: string; success?: string }>;
}

export function ImportWizardDialog({
  type,
  triggerButton,
  onImportSuccess,
  importAction
}: ImportWizardDialogProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult<any> | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "valid" | "invalid">("all");
  const [upsertDuplicates, setUpsertDuplicates] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [executionResult, setExecutionResult] = useState<{ success?: string; error?: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isInventory = type === "inventory";
  const title = isInventory ? "Importar Vehículos (Inventario)" : "Importar Clientes / Contactos";

  const resetWizard = () => {
    setStep(1);
    setFile(null);
    setParseResult(null);
    setActiveTab("all");
    setUpsertDuplicates(false);
    setSubmitting(false);
    setExecutionResult(null);
  };

  const handleDownloadTemplate = (format: TemplateFormat) => {
    try {
      const { buffer, filename, mimeType } = generateTemplateFile(type, format);
      triggerDownload(buffer, filename, mimeType);
      toast.success(`Plantilla modelo ${filename} descargada correctamente.`);
    } catch (err) {
      toast.error(`Error al generar plantilla: ${err instanceof Error ? err.message : "Error desconocido"}`);
    }
  };

  const handleFileProcess = async (uploadedFile: File) => {
    if (!uploadedFile) return;
    setFile(uploadedFile);
    setParsing(true);

    try {
      const arrayBuffer = await uploadedFile.arrayBuffer();
      const result = parseSpreadsheetBuffer(arrayBuffer, type);
      setParseResult(result);
      if (result.totalRows === 0) {
        toast.warning("El archivo seleccionado no contiene filas de datos.");
      } else if (result.invalidRows > 0) {
        toast.warning(`Se encontraron ${result.invalidRows} filas con observaciones.`);
      } else {
        toast.success(`Lectura exitosa: ${result.validRows} filas listas para importar.`);
      }
    } catch (err) {
      toast.error(`Error al procesar archivo: ${err instanceof Error ? err.message : "Formato no compatible"}`);
      setParseResult(null);
    } finally {
      setParsing(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      handleFileProcess(droppedFile);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      handleFileProcess(selectedFile);
    }
  };

  const handleExecuteImport = async () => {
    if (!parseResult || parseResult.validRows === 0) {
      toast.error("No hay filas válidas para importar.");
      return;
    }

    setSubmitting(true);
    setStep(3);

    try {
      const validRowsToSubmit = parseResult.rows
        .filter((r) => r.isValid)
        .map((r) => r.data);

      const payload = {
        rows: validRowsToSubmit,
        options: {
          upsertDuplicates
        }
      };

      const formData = new FormData();
      formData.set("payload", JSON.stringify(payload));

      const res = await importAction(formData);
      if (res.error) {
        setExecutionResult({ error: res.error });
        toast.error(res.error);
      } else {
        setExecutionResult({ success: res.success || "Importación completada exitosamente." });
        toast.success(res.success || "Importación completada.");
        if (onImportSuccess) onImportSuccess();
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Error inesperado durante la importación.";
      setExecutionResult({ error: errorMsg });
      toast.error(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRows = parseResult?.rows.filter((r) => {
    if (activeTab === "valid") return r.isValid;
    if (activeTab === "invalid") return !r.isValid;
    return true;
  }) ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        setOpen(isOpen);
        if (!isOpen) resetWizard();
      }}
    >
      {triggerButton ? (
        <div onClick={() => setOpen(true)} className="inline-block cursor-pointer">
          {triggerButton}
        </div>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <UploadCloud className="h-4 w-4 mr-2" />
          Importar Plantilla
        </Button>
      )}

      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-6">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold">{title}</DialogTitle>
            <div className="flex items-center space-x-2 text-xs text-muted-foreground mr-4">
              <span className={`px-2 py-0.5 rounded-full font-medium ${step === 1 ? "bg-brand text-brand-foreground" : "bg-muted"}`}>
                1. Plantilla
              </span>
              <span>→</span>
              <span className={`px-2 py-0.5 rounded-full font-medium ${step === 2 ? "bg-brand text-brand-foreground" : "bg-muted"}`}>
                2. Carga y Validación
              </span>
              <span>→</span>
              <span className={`px-2 py-0.5 rounded-full font-medium ${step === 3 ? "bg-brand text-brand-foreground" : "bg-muted"}`}>
                3. Resultado
              </span>
            </div>
          </div>
          <DialogDescription>
            {step === 1 && "Descarga la plantilla modelo oficial con las columnas y formatos requeridos."}
            {step === 2 && "Sube tu archivo completado (.xlsx o .csv) para validar los datos antes de guardarlos."}
            {step === 3 && "Procesamiento y consolidación en la base de datos de Autiva."}
          </DialogDescription>
        </DialogHeader>

        {/* STEP 1: DOWNLOAD TEMPLATE & INSTRUCTIONS */}
        {step === 1 && (
          <div className="space-y-4 my-2 overflow-y-auto flex-1 pr-1">
            <Card className="border-brand/20 bg-brand/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center text-brand">
                  <Download className="h-5 w-5 mr-2" />
                  Descargar Plantilla Oficial
                </CardTitle>
                <CardDescription>
                  Utiliza nuestras plantillas prediseñadas con ejemplos y validaciones automáticas.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button
                  onClick={() => handleDownloadTemplate("xlsx")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2" />
                  Descargar Plantilla Excel (.xlsx)
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleDownloadTemplate("csv")}
                  className="border-sky-500/30 text-sky-600 hover:bg-sky-500/10"
                >
                  <FileText className="h-4 w-4 mr-2" />
                  Descargar Plantilla CSV (.csv)
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center text-foreground">
                  <Info className="h-4 w-4 mr-2 text-muted-foreground" />
                  Directrices y Requisitos de Llenado
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs space-y-2 text-muted-foreground">
                {isInventory ? (
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-foreground">VIN / Chasis:</strong> Obligatorio y único para cada vehículo (17 caracteres alfanuméricos).</li>
                    <li><strong className="text-foreground">Marca y Modelo:</strong> Obligatorios (ej. Toyota RAV4, Honda CR-V).</li>
                    <li><strong className="text-foreground">No. Stock:</strong> Si se deja vacío, el sistema le asignará un correlativo automático único.</li>
                    <li><strong className="text-foreground">Precios y Tasas DGII:</strong> Monedas aceptadas: DOP y USD. Se recomienda incluir el CIF USD y CO₂ g/km para el cálculo automático de impuestos vehiculares (17% Primera Placa, Marbete y CO₂).</li>
                  </ul>
                ) : (
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-foreground">Nombre Completo:</strong> Obligatorio para personas físicas o empresas.</li>
                    <li><strong className="text-foreground">Tipo de Cliente:</strong> Especifique 'Persona' o 'Empresa'.</li>
                    <li><strong className="text-foreground">Cédula o RNC:</strong> Se almacenan bajo cifrado militar <strong className="text-foreground">AES-256-GCM</strong>. Las cédulas dominicanas deben tener 11 dígitos y el RNC 9 dígitos válidos matemáticamente ante la DGII.</li>
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* STEP 2: UPLOAD, PARSE, PREVIEW & CONFLICT RESOLUTION */}
        {step === 2 && (
          <div className="space-y-4 my-2 overflow-y-auto flex-1 pr-1">
            {/* File Dropzone */}
             <div className="flex items-center justify-center gap-1 text-sm font-medium">
               Archivo de importación
               <HelpTooltip text="Selecciona un archivo .xlsx, .xls o .csv basado en la plantilla oficial descargada en el paso anterior. El contenido se valida antes de guardarse." />
             </div>
             <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                isDragging
                  ? "border-brand bg-brand/10"
                  : file
                  ? "border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/20"
                  : "border-border hover:border-brand/60 bg-muted/20"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div className="flex flex-col items-center justify-center space-y-2">
                {file ? (
                  <>
                    <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                    <div className="text-sm font-medium text-foreground">{file.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {(file.size / 1024).toFixed(1)} KB · Haz clic o arrastra otro archivo para cambiar
                    </div>
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-8 w-8 text-muted-foreground" />
                    <div className="text-sm font-medium text-foreground">
                      Arrastra tu archivo aquí o haz clic para seleccionarlo
                    </div>
                    <div className="text-xs text-muted-foreground">Soporta formatos .xlsx, .xls y .csv</div>
                  </>
                )}
              </div>
            </div>

            {parsing && (
              <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2 text-brand" />
                Validando y procesando archivo...
              </div>
            )}

            {parseResult && !parsing && (
              <div className="space-y-3">
                {/* Stats & Options Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-muted/40 rounded-md border text-xs">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-foreground">Total Filas:</span>
                    <Badge variant="secondary">{parseResult.totalRows}</Badge>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 ml-2">Válidas:</span>
                    <Badge variant="success">{parseResult.validRows}</Badge>
                    {parseResult.invalidRows > 0 && (
                      <>
                        <span className="font-semibold text-destructive ml-2">Con Errores:</span>
                        <Badge variant="destructive">{parseResult.invalidRows}</Badge>
                      </>
                    )}
                  </div>

                  <div className="flex items-center space-x-2">
                    <Switch
                      id="upsert-toggle"
                      checked={upsertDuplicates}
                      onCheckedChange={setUpsertDuplicates}
                    />
                     <Label htmlFor="upsert-toggle" className="text-xs cursor-pointer">
                       Actualizar existentes si ya existe en el sistema
                     </Label>
                     <HelpTooltip text="Si está activo, una fila con el mismo VIN o documento actualizará el registro existente; si está desactivado, se reportará como duplicado." />
                  </div>
                </div>

                {/* Table Preview */}
                <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
                  <div className="flex items-center justify-between">
                    <TabsList className="h-8">
                      <TabsTrigger value="all" className="text-xs py-1">
                        Todos ({parseResult.totalRows})
                      </TabsTrigger>
                      <TabsTrigger value="valid" className="text-xs py-1 text-emerald-600">
                        Válidos ({parseResult.validRows})
                      </TabsTrigger>
                      {parseResult.invalidRows > 0 && (
                        <TabsTrigger value="invalid" className="text-xs py-1 text-destructive">
                          Con Errores ({parseResult.invalidRows})
                        </TabsTrigger>
                      )}
                    </TabsList>
                  </div>

                  <TabsContent value={activeTab} className="mt-2">
                    <div className="border rounded-md max-h-56 overflow-auto">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="w-12 text-center">Fila</TableHead>
                            <TableHead className="w-20">Estado</TableHead>
                            {isInventory ? (
                              <>
                                <TableHead>VIN / Chasis</TableHead>
                                <TableHead>Marca / Modelo</TableHead>
                                <TableHead>Año</TableHead>
                                <TableHead>Precio Venta</TableHead>
                              </>
                            ) : (
                              <>
                                <TableHead>Nombre / Razón Social</TableHead>
                                <TableHead>Tipo</TableHead>
                                <TableHead>Cédula / RNC</TableHead>
                                <TableHead>Contacto</TableHead>
                              </>
                            )}
                            <TableHead>Observaciones</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredRows.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={7} className="text-center py-4 text-muted-foreground">
                                No hay filas en esta sección.
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredRows.map((row) => (
                              <TableRow key={row.rowIndex} className={!row.isValid ? "bg-destructive/5" : ""}>
                                <TableCell className="text-center font-mono text-muted-foreground">
                                  {row.rowIndex}
                                </TableCell>
                                <TableCell>
                                  {row.isValid ? (
                                    <Badge variant="success" className="text-[10px] px-1.5 py-0">Válido</Badge>
                                  ) : (
                                    <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Error</Badge>
                                  )}
                                </TableCell>
                                {isInventory ? (
                                  <>
                                    <TableCell className="font-mono">{row.data.vin || "-"}</TableCell>
                                    <TableCell>{row.data.make} {row.data.model}</TableCell>
                                    <TableCell>{row.data.year || "-"}</TableCell>
                                    <TableCell>{row.data.list_price ? `${row.data.list_price} ${row.data.list_currency || "DOP"}` : "-"}</TableCell>
                                  </>
                                ) : (
                                  <>
                                    <TableCell className="font-medium">{row.data.full_name || "-"}</TableCell>
                                    <TableCell>{row.data.is_company ? "Empresa" : "Persona"}</TableCell>
                                    <TableCell className="font-mono">{row.data.cedula || row.data.rnc || "-"}</TableCell>
                                    <TableCell>{row.data.email || row.data.phone || "-"}</TableCell>
                                  </>
                                )}
                                <TableCell className="max-w-[220px]">
                                  {row.isValid ? (
                                    <span className="text-muted-foreground">Listo para importar</span>
                                  ) : (
                                    <div className="text-destructive font-medium space-y-0.5">
                                      {Object.values(row.errors).map((err, idx) => (
                                        <div key={idx} className="truncate" title={err}>{err}</div>
                                      ))}
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>
                </Tabs>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: EXECUTION & RESULTS */}
        {step === 3 && (
          <div className="space-y-4 my-6 text-center">
            {submitting && (
              <div className="flex flex-col items-center justify-center space-y-3 py-8">
                <Loader2 className="h-10 w-10 animate-spin text-brand" />
                <div className="text-base font-semibold">Consolidando importación...</div>
                <div className="text-xs text-muted-foreground">
                  Cifrando datos PII, validando registros y guardando en base de datos.
                </div>
              </div>
            )}

            {!submitting && executionResult && (
              <div className="space-y-4 py-4">
                {executionResult.success ? (
                  <div className="flex flex-col items-center space-y-2">
                    <CheckCircle2 className="h-12 w-12 text-emerald-500" />
                    <div className="text-lg font-bold text-foreground">¡Importación Exitosa!</div>
                    <div className="text-sm text-muted-foreground max-w-md">
                      {executionResult.success}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center space-y-2">
                    <XCircle className="h-12 w-12 text-destructive" />
                    <div className="text-lg font-bold text-destructive">Error en la Importación</div>
                    <div className="text-sm text-muted-foreground max-w-md">
                      {executionResult.error}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* DIALOG FOOTER */}
        <DialogFooter className="flex flex-row items-center justify-between sm:justify-between border-t pt-4 w-full">
          {step === 1 && (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={() => setStep(2)}>
                Continuar a Cargar Archivo
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </>
          )}

          {step === 2 && (
            <>
              <Button variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                Atrás
              </Button>
              <Button
                onClick={handleExecuteImport}
                disabled={!parseResult || parseResult.validRows === 0 || parsing || submitting}
                className="bg-brand text-brand-foreground"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Importando...
                  </>
                ) : (
                  <>
                    Proceder con {parseResult?.validRows ?? 0} registros
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </>
                )}
              </Button>
            </>
          )}

          {step === 3 && (
            <Button
              onClick={() => {
                setOpen(false);
                resetWizard();
              }}
              className="w-full"
            >
              Cerrar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
