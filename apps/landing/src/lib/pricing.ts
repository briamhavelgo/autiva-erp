export const PRICING_CURRENCY = "DOP";

export type PlanKey = "starter" | "pro";

export interface Plan {
  key: PlanKey;
  name: string;
  price: number;
  period: string;
  text: string;
  features: string[];
  featured?: boolean;
}

export const PLANS: Record<PlanKey, Plan> = {
  starter: {
    key: "starter",
    name: "Starter",
    price: 4900,
    period: "/mes",
    text: "Para concesionarios que dan el salto del Excel.",
    features: ["Hasta 2 usuarios", "Inventario y ventas", "Emisión de NCF", "Soporte por correo"]
  },
  pro: {
    key: "pro",
    name: "Pro",
    price: 9900,
    period: "/mes",
    text: "Operación completa con taller y finanzas.",
    features: [
      "Hasta 10 usuarios",
      "Todo lo de Starter",
      "CRM de ventas",
      "Taller y repuestos",
      "Finanzas y cobros",
      "Roles y permisos",
      "Soporte prioritario"
    ],
    featured: true
  }
};

export function formatPlanPrice(price: number): string {
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: PRICING_CURRENCY,
    maximumFractionDigits: 0
  }).format(price);
}
