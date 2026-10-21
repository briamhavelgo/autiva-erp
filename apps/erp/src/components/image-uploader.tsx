"use client";

import { useState, ChangeEvent } from "react";
import Image from "next/image";
import { Upload, X } from "lucide-react";
import { HelpTooltip } from "@autiva/ui/components";

interface ImageUploaderProps {
  existingPhotos?: string[];
  maxPhotos?: number;
  onRemoveExisting?: (photoUrl: string) => void;
}

export function ImageUploader({
  existingPhotos = [],
  maxPhotos = 5,
  onRemoveExisting
}: ImageUploaderProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const totalCount = existingPhotos.length + selectedFiles.length;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const incomingFiles = Array.from(e.target.files);

    const availableSlots = maxPhotos - existingPhotos.length;
    if (availableSlots <= 0) return;

    const filesToKeep = incomingFiles.slice(0, availableSlots);
    const newFiles = [...selectedFiles, ...filesToKeep].slice(0, availableSlots);
    setSelectedFiles(newFiles);

    // Revoke old previews
    previews.forEach((p) => URL.revokeObjectURL(p));
    setPreviews(newFiles.map((file) => URL.createObjectURL(file)));
  };

  const handleRemoveNew = (index: number) => {
    const newFiles = selectedFiles.filter((_, i) => i !== index);
    setSelectedFiles(newFiles);

    URL.revokeObjectURL(previews[index] ?? "");
    setPreviews(previews.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
         <span className="flex items-center gap-1">
           Fotos del vehículo ({totalCount} / {maxPhotos})
           <HelpTooltip text="Agrega fotos claras del exterior e interior del vehículo para apoyar el inventario y la venta." />
         </span>
        {totalCount >= maxPhotos ? (
          <span className="font-medium text-warning">Límite máximo de {maxPhotos} fotos alcanzado</span>
        ) : null}
      </div>

      <div className="grid grid-cols-5 gap-3">
        {/* Existing photos */}
        {existingPhotos.map((url, i) => (
          <div key={`existing-${i}`} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
            <Image src={url} alt={`Foto ${i + 1}`} fill sizes="(max-width: 768px) 20vw, 96px" className="object-cover" />
            {onRemoveExisting ? (
              <button
                type="button"
                onClick={() => onRemoveExisting(url)}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                title="Eliminar foto"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
            <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1 text-[10px] text-white">
              #{i + 1}
            </span>
          </div>
        ))}

        {/* New selected photo previews */}
        {previews.map((previewUrl, i) => (
          <div key={`new-${i}`} className="group relative aspect-square overflow-hidden rounded-md border border-brand/50 bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- preview local (blob:), next/image solo lo puede mostrar sin optimizar */}
            <img src={previewUrl} alt={`Nueva foto ${i + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => handleRemoveNew(i)}
              className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
              title="Quitar foto"
            >
              <X className="h-3 w-3" />
            </button>
            <span className="absolute bottom-1 left-1 rounded bg-brand px-1 text-[10px] text-white font-medium">
              Nueva #{existingPhotos.length + i + 1}
            </span>
          </div>
        ))}

        {/* Upload Trigger Dropzone */}
        {totalCount < maxPhotos ? (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-muted-foreground/40 hover:border-brand hover:bg-brand/5 transition-colors">
            <Upload className="h-5 w-5 text-muted-foreground mb-1" />
            <span className="text-[11px] font-medium text-muted-foreground">Agregar</span>
            <input
              type="file"
              name="photos"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        ) : null}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Formatos permitidos: JPG, PNG, WEBP. Máximo 5 MB por imagen. (Máximo {maxPhotos} fotos por vehículo).
      </p>
    </div>
  );
}
