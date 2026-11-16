"use client";

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";

const salesConfig = {
  ventas: { label: "Ventas", color: "var(--color-chart-1)" }
} satisfies ChartConfig;

const workshopConfig = {
  ordenes: { label: "Órdenes", color: "var(--color-chart-3)" }
} satisfies ChartConfig;

const inventoryConfig = {
  in_stock: { label: "En stock", color: "var(--color-chart-1)" },
  available: { label: "Disponible", color: "var(--color-chart-2)" },
  reserved: { label: "Reservado", color: "var(--color-chart-3)" },
  in_repair: { label: "En taller", color: "var(--color-chart-4)" },
  in_transit: { label: "En tránsito", color: "var(--color-chart-5)" }
} satisfies ChartConfig;

export function SalesChart({ data }: { data: { month: string; ventas: number }[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ventas por mes</CardTitle>
        <CardDescription>Últimos 6 meses</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={salesConfig} className="h-[240px] w-full">
          <BarChart data={data} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
            <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
            <Bar dataKey="ventas" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

export function RevenueChart({ data }: { data: { month: string; ingresos: number }[] }) {
  const config = {
    ingresos: { label: "Ingresos", color: "var(--color-chart-2)" }
  } satisfies ChartConfig;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ingresos por mes</CardTitle>
        <CardDescription>Suma de ventas confirmadas (DOP)</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="h-[240px] w-full">
          <LineChart data={data} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} tickFormatter={(v: number) => (v / 1000).toFixed(0) + "k"} />
            <ChartTooltip content={<ChartTooltipContent formatter={(value) => fmtMoney(Number(value))} />} />
            <Line dataKey="ingresos" stroke="var(--color-chart-2)" strokeWidth={2} dot={false} />
          </LineChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

export function InventoryPie({ data }: { data: { status: string; value: number; label: string }[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Inventario por estado</CardTitle>
        <CardDescription>Distribución actual de vehículos</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={inventoryConfig} className="mx-auto aspect-square max-h-[240px] w-full">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent nameKey="label" hideLabel />} />
            <Pie data={data} dataKey="value" nameKey="label" innerRadius={55} outerRadius={85} strokeWidth={2}>
              {data.map((entry) => (
                <Cell key={entry.status} fill={`var(--color-${entry.status})`} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

export function WorkshopChart({ data }: { data: { label: string; ordenes: number }[] }) {
  const hasOrders = data.some((d) => d.ordenes > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Órdenes de taller por estado</CardTitle>
        <CardDescription>Estado actual</CardDescription>
      </CardHeader>
      <CardContent>
        {hasOrders ? (
          <ChartContainer config={workshopConfig} className="h-[240px] w-full">
            <BarChart data={data} accessibilityLayer layout="vertical">
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={90} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
              <Bar dataKey="ordenes" fill="var(--color-chart-3)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed text-center">
            <p className="text-sm text-muted-foreground">Sin órdenes de taller registradas</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
