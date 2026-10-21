"use client";

import { useState } from "react";
import Image from "next/image";
import { Card, CardContent, CardHeader, CardTitle, Button, Input } from "@autiva/ui/components";
import { Trash2, Plus, Image as ImageIcon, X } from "lucide-react";
import { deleteVehiclePhotoAction, uploadVehiclePhotosAction } from "../actions";
import { useToastAction } from "@/lib/use-toast-action";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { HelpLabel } from "@/components/help-label";

export function VehiclePhotosGallery({ vehicleId, photos = [] }: { vehicleId: string; photos: string[] }) {
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(photos[0] ?? null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const deleteAction = useToastAction(deleteVehiclePhotoAction);

  const currentMain = selectedPhoto && photos.includes(selectedPhoto) ? selectedPhoto : (photos[0] ?? null);
  const remainingSlots = 5 - photos.length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-brand" />
          Galería de Fotos ({photos.length} / 5)
        </CardTitle>
        {remainingSlots > 0 ? (
          <FormDialog
            title="Agregar fotos al vehículo"
            description={`Puedes subir hasta ${remainingSlots} foto(s) adicional(es).`}
            action={uploadVehiclePhotosAction}
            submitLabel="Subir fotos"
            trigger={
              <Button size="sm" variant="outline">
                <Plus className="h-4 w-4 mr-1" />
                Agregar fotos
              </Button>
            }
          >
            <input type="hidden" name="vehicle_id" value={vehicleId} />
            <div className="grid gap-2">
               <HelpLabel htmlFor="add-photos" help="Fotos adicionales del vehículo para completar su galería. Acepta JPG, PNG o WEBP, con un máximo de 5 MB por archivo.">Seleccionar fotos (JPG, PNG, WEBP)</HelpLabel>
              <Input
                id="add-photos"
                name="photos"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                required
              />
              <p className="text-xs text-muted-foreground">
                Máximo 5 MB por archivo. (Espacios disponibles: {remainingSlots})
              </p>
            </div>
          </FormDialog>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {photos.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
            <ImageIcon className="h-10 w-10 text-muted-foreground/40 mb-2" />
            <p className="text-sm font-medium text-muted-foreground">Sin fotos registradas</p>
            <p className="text-xs text-muted-foreground/80 mt-1">Sube hasta 5 fotos para este vehículo</p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Main photo preview */}
            {currentMain ? (
              <div className="group relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
                <Image
                  src={currentMain}
                  alt="Vista principal"
                  fill
                  sizes="(max-width: 768px) 100vw, 720px"
                  className="object-cover cursor-pointer transition-transform duration-200 group-hover:scale-105"
                  onClick={() => setLightboxUrl(currentMain)}
                />
                <div className="absolute right-2 top-2 flex gap-1 opacity-90 transition-opacity">
                  <ConfirmDialog
                    title="¿Eliminar foto?"
                    description="La foto se eliminará permanentemente de Supabase Storage."
                    action={deleteAction.submit}
                    confirmLabel="Eliminar foto"
                    destructive
                    hiddenInputs={[
                      { name: "vehicle_id", value: vehicleId },
                      { name: "photo_url", value: currentMain }
                    ]}
                    trigger={
                      <Button
                        size="icon"
                        variant="destructive"
                        className="h-8 w-8 rounded-full bg-black/60 hover:bg-destructive"
                        title="Eliminar foto"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    }
                  />
                </div>
              </div>
            ) : null}

            {/* Thumbnails list */}
            <div className="grid grid-cols-5 gap-2">
              {photos.map((url, idx) => (
                <div
                  key={url}
                  onClick={() => setSelectedPhoto(url)}
                  className={`group relative aspect-square cursor-pointer overflow-hidden rounded-md border-2 transition-all ${
                    url === currentMain ? "border-brand ring-2 ring-brand/30" : "border-transparent opacity-75 hover:opacity-100"
                  }`}
                >
                  <Image src={url} alt={`Miniatura ${idx + 1}`} fill sizes="120px" className="object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white">
                    #{idx + 1}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      {/* Lightbox Dialog */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-lg">
            <Image
              src={lightboxUrl}
              alt="Vista ampliada"
              width={1600}
              height={1200}
              sizes="90vw"
              className="max-h-[85vh] w-auto object-contain"
            />
            <button
              onClick={() => setLightboxUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-white hover:bg-black"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
