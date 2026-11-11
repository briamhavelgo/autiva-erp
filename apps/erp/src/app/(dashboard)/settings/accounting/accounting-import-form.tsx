"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { ACCOUNTING_CATALOG_HEADERS } from "@/lib/accounting-catalog-import";
import { importAccountingCatalogAction } from "./actions";

export function AccountingCatalogImportForm() {
  const [state, submit, pending] = useActionState(importAccountingCatalogAction, {});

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
        </div>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="accounting-catalog-file">Archivo CSV</Label>
            <Input
              id="accounting-catalog-file"
              name="file"
              type="file"
              accept=".csv,text/csv"
              required
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? "Importando…" : "Importar catálogo"}
          </Button>
        </form>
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
