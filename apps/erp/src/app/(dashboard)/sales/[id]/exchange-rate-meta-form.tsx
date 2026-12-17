"use client";

import { useState } from "react";
import { Button, HelpTooltip, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { EXCHANGE_RATE_SOURCES, EXCHANGE_RATE_SOURCE_LABELS, isExchangeRateSource, type ExchangeRateSource } from "@/lib/exchange-rate-meta";
import { registerOrderExchangeRateMetaAction } from "../actions";

// Órdenes en USD anteriores a la fecha y la fuente de la tasa: se completan aquí antes de facturar.
// No cambia la tasa; después de facturar la base de datos no deja modificar nada.
export function ExchangeRateMetaForm({ orderId }: { orderId: string }) {
  const register = useToastAction(registerOrderExchangeRateMetaAction);
  const [source, setSource] = useState<ExchangeRateSource | "">("");

  return (
    <form action={register.submit} className="grid gap-2 rounded-md border border-dashed p-3">
      <input type="hidden" name="order_id" value={orderId} />
      <p className="text-xs text-muted-foreground">
        Esta orden no tiene la fecha ni la fuente de la tasa. Regístralas para poder facturar; la tasa no cambia.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          name="tasa_cambio_fecha"
          type="date"
          required
          aria-label="Fecha de la tasa"
          max={new Date().toISOString().slice(0, 10)}
        />
        <Select
          name="tasa_cambio_fuente"
          required
          value={source}
          onValueChange={(value) => { if (isExchangeRateSource(value)) setSource(value); }}
        >
          <SelectTrigger aria-label="Fuente de la tasa"><SelectValue placeholder="Fuente de la tasa" /></SelectTrigger>
          <SelectContent>
            {EXCHANGE_RATE_SOURCES.map((item) => (
              <SelectItem key={item} value={item}>{EXCHANGE_RATE_SOURCE_LABELS[item]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-1.5">
        <Button type="submit" size="sm" variant="outline" disabled={register.pending}>Registrar fecha y fuente</Button>
        <HelpTooltip text="Solo registra a qué fecha corresponde la tasa y de qué fuente proviene para poder facturar; la tasa de la orden no cambia." />
      </div>
    </form>
  );
}
