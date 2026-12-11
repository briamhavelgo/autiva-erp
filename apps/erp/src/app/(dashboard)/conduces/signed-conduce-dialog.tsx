"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { uploadSignedConduceAction } from "./actions";

/** Adjunta el conduce firmado (PDF o foto). Si ya hay uno, lo reemplaza. */
export function SignedConduceDialog({ exitId, conduceNo, replacing }: { exitId: string; conduceNo: string; replacing: boolean }) {
  return (
    <FormDialog
      title={`${replacing ? "Reemplazar" : "Adjuntar"} el conduce firmado ${conduceNo}`}
      description="Sube el papel firmado por quien recibe el vehículo. Acepta PDF, JPG, PNG o WEBP de hasta 10 MB."
      action={uploadSignedConduceAction}
      submitLabel={replacing ? "Reemplazar archivo" : "Adjuntar archivo"}
      hiddenInputs={[{ name: "exit_id", value: exitId }]}
      trigger={<Button type="button" size="sm" variant="outline">{replacing ? "Reemplazar archivo" : "Adjuntar firmado"}</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`signed-file-${exitId}`}>Archivo del conduce firmado</Label>
        <Input id={`signed-file-${exitId}`} name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" />
      </div>
    </FormDialog>
  );
}
