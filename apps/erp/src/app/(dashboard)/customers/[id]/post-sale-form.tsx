"use client";

import { Button, Card, CardContent, CardHeader, CardTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { updateCustomerSatisfactionAction } from "../actions";
import { HelpLabel } from "@/components/help-label";

export function PostSaleForm({ customerId }: { customerId: string }) {
  const { submit, pending } = useToastAction(updateCustomerSatisfactionAction);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">Registrar Encuesta / Opinión Post-Venta</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={submit} className="space-y-4">
          <input type="hidden" name="customer_id" value={customerId} />

          <div className="space-y-2">
             <HelpLabel htmlFor="rating" help="Valoración general de la experiencia del cliente, desde 1 (deficiente) hasta 5 (excelente).">Calificación General (1 a 5 estrellas)</HelpLabel>
            <Select name="rating" defaultValue="5">
              <SelectTrigger id="rating">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="5">5 ★★★★★ - Excelente servicio</SelectItem>
                <SelectItem value="4">4 ★★★★☆ - Muy bueno</SelectItem>
                <SelectItem value="3">3 ★★★☆☆ - Aceptable</SelectItem>
                <SelectItem value="2">2 ★★☆☆☆ - Regular / A mejorar</SelectItem>
                <SelectItem value="1">1 ★☆☆☆☆ - Deficiente</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
             <HelpLabel htmlFor="feedback" help="Comentarios concretos del cliente sobre la entrega, atención recibida, garantía o cualquier aspecto de la experiencia.">Comentarios de la Encuesta / Experiencia Post-Venta</HelpLabel>
            <Textarea
              id="feedback"
              name="feedback"
              placeholder="Detalles de satisfacción con la entrega del vehículo, atención recibida o garantía..."
              rows={3}
            />
          </div>

          <Button type="submit" disabled={pending} size="sm">
            {pending ? "Guardando..." : "Guardar Encuesta Post-Venta"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
