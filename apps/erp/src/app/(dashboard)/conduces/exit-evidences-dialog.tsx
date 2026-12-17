"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { EXIT_EVIDENCE_PHASE_LABELS, MAX_EVIDENCES_PER_PHASE, type ExitEvidencePhase } from "@/lib/vehicle-exit-evidences";
import { uploadExitEvidencesAction } from "./evidence-actions";

/** Agrega fotos de la salida o del regreso de un conduce (varias a la vez, solo imágenes). */
export function ExitEvidencesDialog({ exitId, conduceNo, phase }: { exitId: string; conduceNo: string; phase: ExitEvidencePhase }) {
  const label = EXIT_EVIDENCE_PHASE_LABELS[phase].toLowerCase();
  return (
    <FormDialog
      title={`Agregar fotos ${label} · ${conduceNo}`}
      description={`Acepta JPG, PNG o WEBP. Puedes elegir varias; hasta 10 MB en total por envío y ${MAX_EVIDENCES_PER_PHASE} fotos por etapa.`}
      action={uploadExitEvidencesAction}
      submitLabel="Guardar fotos"
      hiddenInputs={[{ name: "exit_id", value: exitId }, { name: "phase", value: phase }]}
      trigger={<Button type="button" size="sm" variant="outline">Agregar fotos</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`exit-evidence-files-${phase}-${exitId}`}>Fotos *</Label>
        <Input
          id={`exit-evidence-files-${phase}-${exitId}`}
          name="files"
          type="file"
          multiple
          required
          accept="image/jpeg,image/png,image/webp"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`exit-evidence-note-${phase}-${exitId}`}>Nota (opcional)</Label>
        <Input
          id={`exit-evidence-note-${phase}-${exitId}`}
          name="note"
          maxLength={300}
          placeholder="Por ejemplo: rayón en el guardalodo derecho"
        />
      </div>
    </FormDialog>
  );
}
