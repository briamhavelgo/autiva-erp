"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { ACCOUNTING_CATALOG_HEADERS, parseAccountingCatalogCsv, type KnownAccountingAccount } from "@/lib/accounting-catalog-import";
import { ACCOUNTING_CATALOG_TEMPLATE } from "@/lib/accounting-imports";
import { importAccountingCatalogAction } from "./actions";

export function AccountingCatalogImportForm({ knownAccounts }: { knownAccounts: KnownAccountingAccount[] }) {
  const [state, submit, pending] = useActionState(importAccountingCatalogAction, {});
  const [preview, setPreview] = useState<ReturnType<typeof parseAccountingCatalogCsv> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const canImport = preview !== null && preview.rows.length > 0 && preview.errors.length === 0;

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setPreview(null);
    if (!file) {
      setPreview(null);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPreview({ rows: [], errors: [{ line: 1, message: "El archivo supera el máximo de 2 MB." }] });
      return;
    }
    const content = await file.text();
    if (fileInput.current?.files?.[0] === file) {
      setPreview(parseAccountingCatalogCsv(content, knownAccounts));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Importar catálogo contable</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>CSV con las columnas: {ACCOUNTING_CATALOG_HEADERS.join(", ")}.</p>
          <p>
            La importación es atómica: si una fila falla no se crea ninguna cuenta. No se borran cuentas existentes
            ni se carga un catálogo por defecto.
          </p>
          <a
            className="inline-block underline underline-offset-4"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(ACCOUNTING_CATALOG_TEMPLATE)}`}
            download="plantilla-catalogo-contable.csv"
          >
            Descargar plantilla CSV
          </a>
        </div>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="accounting-catalog-file">Archivo CSV</Label>
            <Input
              id="accounting-catalog-file"
              ref={fileInput}
              name="file"
              type="file"
              accept=".csv,text/csv"
              required
              onChange={previewFile}
            />
          </div>
          <Button type="submit" disabled={pending || !canImport}>
            {pending ? "Importando…" : "Importar catálogo"}
          </Button>
        </form>
        {preview ? (
          <section aria-live="polite" className="space-y-2 rounded-lg border p-3 text-sm">
            <h3 className="font-medium">Vista previa: {preview.rows.length} cuenta(s) válidas</h3>
            {preview.errors.length > 0 ? (
              <div role="alert" className="text-destructive">
                <p>{preview.errors.length} error(es); no se importará el archivo.</p>
                <ul className="list-inside list-disc">
                  {preview.errors.slice(0, 5).map((issue, index) => (
                    <li key={`${issue.line}-${index}`}>Línea {issue.line}: {issue.message}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <ul className="list-inside list-disc text-muted-foreground">
                {preview.rows.slice(0, 5).map((row) => <li key={row.identifier}>{row.identifier} · {row.name}</li>)}
              </ul>
            )}
            {preview.rows.length > 5 ? <p className="text-muted-foreground">… y {preview.rows.length - 5} cuenta(s) más.</p> : null}
          </section>
        ) : null}
        {state.error ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="font-medium text-destructive">No se importó el catálogo</p>
            <p className="mt-1 whitespace-pre-line">{state.error}</p>
          </div>
        ) : null}
        {state.success ? (
          <p role="status" className="rounded-lg border p-3 text-sm">{state.success}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
