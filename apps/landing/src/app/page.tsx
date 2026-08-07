import Link from "next/link";
import {
  Car, ShoppingCart, BadgeDollarSign, Wrench, Wallet, Target,
  ArrowRight, Check, ShieldCheck, Building2, Landmark
} from "lucide-react";
import { Button } from "@eltanque/ui/components";

const NAV = [
  { href: "#producto", label: "Producto" },
  { href: "#precios", label: "Precios" },
  { href: "#equipo", label: "Equipo" }
];

const FEATURES = [
  { icon: Car, title: "Inventario", text: "Patio, tránsito, subastas y consignación. Costos, márgenes y estado por unidad." },
  { icon: ShoppingCart, title: "Compras y subastas", text: "Órdenes de compra, costos de importación y registro de pujas." },
  { icon: BadgeDollarSign, title: "Ventas y contratos", text: "Financiamiento, apartados y contratos con firmas y trazabilidad." },
  { icon: Wrench, title: "Taller", text: "Órdenes de trabajo, diagnóstico, mecánicos y repuestos." },
  { icon: Wallet, title: "Finanzas y NCF", text: "Caja, cuentas, cobros, pagos y emisión de NCF conforme a DGII." },
  { icon: Target, title: "CRM", text: "Pipeline de ventas con kanban: del lead ganado hasta el contrato." }
];

const PRICING = [
  {
    name: "Starter",
    price: "RD$ 4,900",
    period: "/mes",
    text: "Para concesionarios que dan el salto del Excel.",
    features: ["Hasta 2 usuarios", "Inventario y ventas", "CRM básico", "Emisión de NCF", "Soporte por correo"]
  },
  {
    name: "Pro",
    price: "RD$ 9,900",
    period: "/mes",
    text: "Operación completa con taller y finanzas.",
    features: ["Hasta 10 usuarios", "Todo lo de Starter", "Taller y repuestos", "Finanzas y cobros", "Roles y permisos", "Soporte prioritario"],
    featured: true
  },
  {
    name: "Enterprise",
    price: "A medida",
    period: "",
    text: "Multi-sucursal y personalización.",
    features: ["Usuarios ilimitados", "Multi-oficina", "API y exportaciones", "Onboarding dedicado", "SLA garantizado"]
  }
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#070b12] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070b12]/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-brand text-brand-foreground">
              <Car className="h-5 w-5" />
            </div>
            <span className="font-display text-lg uppercase tracking-wide">Autiva</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-white/70 md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="transition-colors hover:text-white">{n.label}</a>
            ))}
            <Button asChild variant="ghost" size="sm" className="text-white/70 hover:bg-white/10 hover:text-white">
              <Link href="/login">Acceso</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/contacto">Solicitar demo</Link>
            </Button>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="grid-lines absolute inset-0" />
        <div className="glow absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-20 pt-24 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:pt-32">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-brand-muted">
              El Tanque SaaS · República Dominicana
            </p>
            <h1 className="font-display text-5xl uppercase leading-[0.95] sm:text-6xl lg:text-7xl">
              El <span className="text-gradient">patio</span>, el taller y la caja en un solo sistema
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/60">
              Autiva integra inventario, ventas con financiamiento, taller, CRM y emisión de NCF para concesionarios dominicanos. Tu operación completa, de la puja a la entrega.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/contacto">Solicitar demo <ArrowRight /></Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <Link href="#producto">Ver funcionalidades</Link>
              </Button>
            </div>
            <div className="mt-10 grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-6">
              {[
                ["1", "Pila de datos, cero papel"],
                ["24/7", "NCF al día con DGII"],
                ["x2", "Rotación de patio"]
              ].map(([n, l]) => (
                <div key={n}>
                  <p className="font-display text-2xl text-white">{n}</p>
                  <p className="mt-1 text-xs text-white/50">{l}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative hidden lg:block">
            <div className="absolute -inset-4 rounded-2xl bg-brand/20 blur-2xl" />
            <div className="relative rounded-xl border border-white/15 bg-[#0b1120] p-4 shadow-2xl">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                <p className="ml-3 text-xs text-white/40">panel · inventario</p>
              </div>
              <div className="mt-4 space-y-2">
                {[
                  ["Honda Civic 2021", "Disponible", "RD$ 1,190,000", "bg-emerald-400/80"],
                  ["Hyundai Tucson 2020", "En taller", "RD$ 1,650,000", "bg-amber-400/80"],
                  ["VW Golf 2019", "En tránsito", "RD$ 1,320,000", "bg-sky-400/80"]
                ].map(([name, tag, price, dot]) => (
                  <div key={name} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 p-3">
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-md ${dot}`} />
                      <div>
                        <p className="text-sm font-medium">{name}</p>
                        <p className="text-xs text-white/40">{tag}</p>
                      </div>
                    </div>
                    <p className="text-sm font-semibold text-brand-muted">{price}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {["Caja hoy", "Por cobrar", "Margen mes"].map((k) => (
                  <div key={k} className="rounded-lg border border-white/10 bg-white/5 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-white/40">{k}</p>
                    <p className="mt-1 text-sm font-semibold">—</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="producto" className="mx-auto max-w-6xl px-4 py-20">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-muted">Producto</p>
        <h2 className="mt-2 font-display text-4xl uppercase sm:text-5xl">
          Una plataforma. <span className="text-white/40">Cada área conectada.</span>
        </h2>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="group rounded-xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-brand/50 hover:bg-white/[0.06]">
              <f.icon className="h-7 w-7 text-brand-muted" />
              <h3 className="mt-4 text-lg font-bold">{f.title}</h3>
              <p className="mt-2 text-sm text-white/55">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/10 bg-white/[0.02]">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 lg:grid-cols-3">
          {[
            { icon: Landmark, title: "NCF nativo", text: "Secuencias B01/B02/B14/B15 por concesionario, controlados según la normativa DGII." },
            { icon: ShieldCheck, title: "Multi-tenant seguro", text: "Cada concesionario aísla su data con seguridad a nivel de fila. Cédulas y RNC cifrados." },
            { icon: Building2, title: "Multi-oficina", text: "Sucursales, roles por usuario y pistas de auditoría de cada movimiento." }
          ].map((b) => (
            <div key={b.title} className="flex gap-4">
              <b.icon className="mt-1 h-6 w-6 shrink-0 text-brand-muted" />
              <div>
                <h3 className="text-lg font-bold">{b.title}</h3>
                <p className="mt-2 text-sm text-white/55">{b.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section id="precios" className="mx-auto max-w-6xl px-4 py-20">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-muted">Precios</p>
        <h2 className="mt-2 font-display text-4xl uppercase sm:text-5xl">Planes simples</h2>
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {PRICING.map((p) => (
            <div
              key={p.name}
              className={`relative rounded-xl border p-6 ${
                p.featured ? "border-brand bg-brand/10 shadow-lg shadow-brand/20" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              {p.featured ? (
                <p className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-0.5 text-xs font-bold text-brand-foreground">Recomendado</p>
              ) : null}
              <p className="text-sm font-semibold uppercase tracking-wider text-white/50">{p.name}</p>
              <p className="mt-3 font-display text-4xl">
                {p.price} <span className="text-base font-body text-white/40">{p.period}</span>
              </p>
              <p className="mt-3 text-sm text-white/55">{p.text}</p>
              <ul className="mt-6 space-y-2.5">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-white/75">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-muted" /> {f}
                  </li>
                ))}
              </ul>
              <Button asChild variant={p.featured ? "default" : "outline"} className={`mt-8 w-full ${p.featured ? "" : "border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"}`}>
                <Link href="/contacto">Solicitar demo</Link>
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="relative overflow-hidden border-t border-white/10">
        <div className="glow absolute inset-0" />
        <div className="relative mx-auto max-w-4xl px-4 py-20 text-center">
          <h2 className="font-display text-4xl uppercase sm:text-5xl">Tu próximo auto vendido empieza aquí</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/60">
            Cuéntanos de tu concesionario y agenda una demo guiada con nuestro equipo.
          </p>
          <Button asChild size="lg" className="mt-8">
            <Link href="/contacto">Agendar demo <ArrowRight /></Link>
          </Button>
        </div>
      </section>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-white/40 sm:flex-row">
          <p>© {new Date().getFullYear()} Autiva · El Tanque SaaS</p>
          <p>Hecho para concesionarios en República Dominicana</p>
        </div>
      </footer>
    </div>
  );
}
