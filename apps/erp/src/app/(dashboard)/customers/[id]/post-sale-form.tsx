"use client";

import { Button, Card, CardContent, CardHeader, CardTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { updateCustomerSatisfactionAction } from "../actions";
import { HelpLabel } from "@/components/help-label";

export interface PostSaleInitial {
  rating: number | null;
  feedback: string | null;
  warrantyStatus: "none" | "active" | "expired";
  warrantyNotes: string | null;
}

export function PostSaleForm({ customerId, initial }: { customerId: string; initial?: PostSaleInitial }) {
  const { submit, pending } = useToastAction(updateCustomerSatisfactionAction);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">Encuesta y garantía post-venta</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={submit} className="space-y-4">
          <input type="hidden" name="customer_id" value={customerId} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <HelpLabel htmlFor="rating" help="Valoración general de la experiencia del cliente, desde 1 (deficiente) hasta 5 (excelente).">Calificación general (1 a 5 estrellas)</HelpLabel>
              <Select name="rating" defaultValue={String(initial?.rating ?? 5)}>
                <SelectTrigger id="rating">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 - Excelente servicio</SelectItem>
                  <SelectItem value="4">4 - Muy bueno</SelectItem>
                  <SelectItem value="3">3 - Aceptable</SelectItem>
                  <SelectItem value="2">2 - Regular / a mejorar</SelectItem>
                  <SelectItem value="1">1 - Deficiente</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <HelpLabel htmlFor="warranty_status" help="Estado manual de la garantía del vehículo. No sustituye un módulo formal de reclamaciones.">Garantía post-venta</HelpLabel>
              <Select name="warranty_status" defaultValue={initial?.warrantyStatus ?? "none"}>
                <SelectTrigger id="warranty_status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin registrar</SelectItem>
                  <SelectItem value="active">Activa</SelectItem>
                  <SelectItem value="expired">Vencida</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <HelpLabel htmlFor="feedback" help="Comentarios del cliente sobre la entrega, atención, garantía o cualquier aspecto de la experiencia.">Comentarios de la encuesta</HelpLabel>
            <Textarea id="feedback" name="feedback" defaultValue={initial?.feedback ?? ""} placeholder="Detalles de satisfacción con la entrega, atención o garantía..." rows={3} />
          </div>

          <div className="space-y-2">
            <HelpLabel htmlFor="warranty_notes" help="Notas internas sobre la garantía: vigencia, cobertura o incidencias registradas.">Notas de garantía</HelpLabel>
            <Textarea id="warranty_notes" name="warranty_notes" defaultValue={initial?.warrantyNotes ?? ""} placeholder="Vigencia, cobertura o incidencias..." rows={2} />
          </div>

          <Button type="submit" disabled={pending} size="sm">
            {pending ? "Guardando..." : "Guardar encuesta y garantía"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
