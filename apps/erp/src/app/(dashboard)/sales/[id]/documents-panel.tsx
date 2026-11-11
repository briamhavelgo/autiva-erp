"use client";

import { useActionState, useState } from "react";
import { Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import {
  SALE_DOCUMENT_LABELS,
  SALE_DOCUMENT_LITERAL_LISTS,
  requiredSaleDocumentCodes,
  type SaleDocumentBaseModality
} from "@/lib/sale-document-requirements";
import { uploadSaleDocumentAction } from "./documents-actions";

interface SaleDocument {
  id: string;
  name: string;
  mime: string | null;
  size: number | null;
  created_at: string;
}

export function SaleDocumentsPanel({ orderId, documents }: { orderId: string; documents: SaleDocument[] }) {
  const [state, action, pending] = useActionState(uploadSaleDocumentAction, {});
  const [modality, setModality] = useState<SaleDocumentBaseModality>("bank_cash");
  const [hasDiscount, setHasDiscount] = useState(false);
  const [hasTradeIn, setHasTradeIn] = useState(false);
  const [hasDealerAdditional, setHasDealerAdditional] = useState(false);
  const checklistCodes = requiredSaleDocumentCodes({ modality, hasDiscount, hasTradeIn, hasDealerAdditional });

  return (
    <div className="space-y-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input type="hidden" name="order_id" value={orderId} />
        <div className="space-y-2">
          <Label htmlFor="sale-document-code">Tipo de documento</Label>
          <Select name="sale_document_code" required>
            <SelectTrigger id="sale-document-code"><SelectValue placeholder="Selecciona un tipo de documento" /></SelectTrigger>
            <SelectContent>
              {Object.entries(SALE_DOCUMENT_LABELS).map(([code, label]) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="sale-document-title">Título (opcional)</Label>
          <Input id="sale-document-title" name="title" placeholder="Contrato firmado" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sale-document-file">Archivo</Label>
          <Input id="sale-document-file" name="file" type="file" required />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Subiendo..." : "Agregar documento"}
          </Button>
          {state.error ? <p className="mt-2 text-sm text-destructive">{state.error}</p> : null}
          {state.success ? <p className="mt-2 text-sm text-muted-foreground">{state.success}</p> : null}
        </div>
      </form>

      <div className="rounded-lg border p-3">
        <p className="font-medium">Checklist documental D2</p>
        <p className="text-xs text-muted-foreground">Vista previa del expediente. La política sigue en borrador hasta configurar sus etapas y obtener la aprobación documental aplicable.</p>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="document-modality">Modalidad</Label>
            <Select value={modality} onValueChange={(value) => setModality(value as SaleDocumentBaseModality)}>
              <SelectTrigger id="document-modality" className="w-72"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["bank_cash", "bank", "alfa_global"] as const).map((key) => (
                  <SelectItem key={key} value={key}>{SALE_DOCUMENT_LITERAL_LISTS[key].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={hasDiscount} onCheckedChange={(value) => setHasDiscount(Boolean(value))} />
            Aplica descuento
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={hasTradeIn} onCheckedChange={(value) => setHasTradeIn(Boolean(value))} />
            Incluye permuta
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={hasDealerAdditional} onCheckedChange={(value) => setHasDealerAdditional(Boolean(value))} />
            Incluye adicional interno
          </label>
        </div>
        {modality === "bank_cash" ? (
          <p className="mt-2 text-xs text-amber-600">Contado usa la lista D2 indicada por Producto; falta contrastarla con el modelo oficial antes de activarla.</p>
        ) : null}
        <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
          {checklistCodes.map((code) => <li key={code}>• {SALE_DOCUMENT_LABELS[code] ?? code}</li>)}
        </ul>
      </div>

      {documents.length > 0 ? (
        <ul className="space-y-2 text-sm">
          {documents.map((document) => (
            <li key={document.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <a className="font-medium underline-offset-4 hover:underline" href={`/api/documents/${document.id}`} target="_blank" rel="noreferrer">
                  {document.name}
                </a>
                <p className="text-xs text-muted-foreground">
                  {fmtDate(document.created_at)}{document.size ? ` · ${Math.max(1, Math.round(document.size / 1024))} KB` : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay documentos vinculados a esta orden.</p>
      )}
    </div>
  );
}
