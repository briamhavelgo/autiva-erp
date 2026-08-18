import Link from "next/link";
import {
  Car, ShoppingCart, BadgeDollarSign, Wrench, Wallet, Target,
  ArrowRight, Check, ShieldCheck, Building2, Landmark
} from "lucide-react";
import { Button } from "@autiva/ui/components";
import { getLandingUserSession } from "@/lib/session";
import { UserMenu } from "@/components/user-menu";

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

const TRUST = [
  { icon: Landmark, title: "NCF nativo", text: "Secuencias B01/B02/B14/B15 por concesionario, controladas según la normativa DGII." },
  { icon: ShieldCheck, title: "Multi-tenant seguro", text: "Cada concesionario aísla su data con seguridad a nivel de fila. Cédulas y RNC cifrados." },
  { icon: Building2, title: "Multi-oficina", text: "Sucursales, roles por usuario y pistas de auditoría de cada movimiento." }
];

const PRICING = [
  {
    name: "Starter",
    price: "RD$ 4,900",
    period: "/mes",
    text: "Para concesionarios que dan el salto del Excel.",
    features: ["Hasta 2 usuarios", "Inventario y ventas", "Emisión de NCF", "Soporte por correo"]
  },
  {
    name: "Pro",
    price: "RD$ 9,900",
    period: "/mes",
    text: "Operación completa con taller y finanzas.",
    features: ["Hasta 10 usuarios", "Todo lo de Starter", "CRM de ventas", "Taller y repuestos", "Finanzas y cobros", "Roles y permisos", "Soporte prioritario"],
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

const MOCK_VEHICLES = [
  { icon: Car, name: "Honda Civic 2023", status: "Disponible", price: "RD$ 1,450,000", code: "INV-089", tone: "text-brand-muted", dot: "bg-brand", active: true },
  { icon: Wrench, name: "Hyundai Tucson 2022", status: "En taller", price: "RD$ 1,890,000", code: "INV-092", tone: "text-amber-400", dot: "bg-amber-400", active: false },
  { icon: ShoppingCart, name: "VW Golf 2021", status: "Apartado", price: "RD$ 1,320,000", code: "INV-095", tone: "text-sky-300", dot: "bg-sky-300", active: false }
];

const MOCK_METRICS = [
  { label: "Caja hoy", value: "RD$ 4.2M", tone: "text-brand-muted" },
  { label: "Por cobrar", value: "RD$ 1.1M", tone: "text-amber-400" },
  { label: "Margen mes", value: "14.5%", tone: "text-white" }
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Autiva",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  inLanguage: "es-DO",
  description: "ERP y CRM para concesionarios de vehículos en República Dominicana: inventario, ventas con financiamiento, taller, finanzas y emisión de NCF conforme a DGII.",
  offers: [
    { "@type": "Offer", name: "Starter", price: "4900", priceCurrency: "DOP" },
    { "@type": "Offer", name: "Pro", price: "9900", priceCurrency: "DOP" }
  ]
};

export default async function LandingPage() {
  const session = await getLandingUserSession();
  const erpUrl = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";
  const destinationHref = session?.isSuperadmin ? "/admin" : erpUrl;
  const destinationLabel = session?.isSuperadmin ? "Panel Admin" : "Ir al ERP";

  return (
    <div className="min-h-screen bg-[#070b12] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070b12]/60 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2" aria-label="Autiva — inicio">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-brand text-brand-foreground">
              <Car className="h-5 w-5" aria-hidden />
            </div>
            <span className="font-display text-lg uppercase tracking-wider">Autiva</span>
          </Link>
          <nav className="hidden items-center gap-2 md:flex" aria-label="Principal">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                className="rounded px-3 py-2 text-xs font-bold uppercase tracking-widest text-white/60 transition-colors hover:bg-white/5 hover:text-white"
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            {session ? (
              <>
                <Button asChild size="sm" className="bg-brand text-brand-foreground hover:bg-brand/90">
                  <a href={destinationHref}>{destinationLabel}</a>
                </Button>
                <UserMenu
                  userName={session.profile?.full_name || "Usuario"}
                  userEmail={session.user.email}
                  role={session.profile?.role}
                  dealerName={session.dealer?.name}
                  avatarUrl={session.profile?.avatar_url}
                  isSuperAdmin={session.isSuperadmin}
                />
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden text-white/70 hover:bg-white/10 hover:text-white sm:inline-flex">
                  <Link href="/login">Acceso</Link>
                </Button>
                <Button asChild size="sm" className="bg-brand text-brand-foreground hover:bg-brand/90">
                  <Link href="/contacto">Solicitar demo</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden" aria-label="Presentación">
          <div className="grid-lines absolute inset-0" aria-hidden />
          <div className="glow absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl gap-16 px-4 pb-24 pt-20 lg:grid-cols-2 lg:items-center lg:pt-28">
            <div>
              <p className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1">
                <span className="h-2 w-2 animate-pulse rounded-full bg-brand" aria-hidden />
                <span className="text-xs font-bold uppercase tracking-widest text-white/60">Autiva SaaS · República Dominicana</span>
              </p>
              <h1 className="font-display text-5xl uppercase leading-[0.95] sm:text-6xl lg:text-7xl">
                El <span className="text-gradient">patio</span>, el taller y la caja en un solo sistema
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/60">
                Plataforma integral diseñada para concesionarios dominicanos. Conecta tu inventario, ventas con financiamiento, taller, CRM y facturación con NCF en tiempo real.
              </p>
              <div className="mt-10 flex flex-wrap gap-4">
                <Button asChild size="lg" className="bg-brand text-brand-foreground shadow-[0_0_20px_oklch(0.61_0.19_225/0.35)] hover:bg-brand/90">
                  <Link href="/contacto">Solicitar demo <ArrowRight aria-hidden /></Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="border-white/15 bg-transparent text-white hover:bg-white/5 hover:text-white">
                  <Link href="#producto">Ver funcionalidades</Link>
                </Button>
              </div>
              <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-8">
                {[
                  ["1", "Pila de datos, cero papel"],
                  ["24/7", "NCF al día con DGII"],
                  ["x2", "Rotación de patio"]
                ].map(([n, l]) => (
                  <div key={n}>
                    <dd className="font-display text-2xl text-brand-muted">{n}</dd>
                    <dt className="mt-1 text-xs font-bold uppercase tracking-widest text-white/50">{l}</dt>
                  </div>
                ))}
              </dl>
            </div>

            <div className="relative hidden lg:block" aria-hidden>
              <div className="absolute -inset-4 rounded-full bg-brand/10 blur-3xl" />
              <div className="glass-card relative rounded-xl p-6 shadow-2xl">
                <div className="mb-6 flex items-center justify-between border-b border-white/10 pb-4">
                  <p className="text-xs font-bold uppercase tracking-widest">Inventario en vivo</p>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  </span>
                </div>
                <div className="mb-6 space-y-3">
                  {MOCK_VEHICLES.map((v) => (
                    <div
                      key={v.code}
                      className={`flex items-center justify-between rounded-lg bg-white/5 p-3 transition-colors hover:bg-white/10 ${v.active ? "border-l-2 border-brand" : ""}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded bg-white/5">
                          <v.icon className={`h-5 w-5 ${v.tone}`} />
                        </div>
                        <div>
                          <p className="text-sm font-bold">{v.name}</p>
                          <p className={`flex items-center gap-1.5 text-xs ${v.tone}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${v.dot}`} /> {v.status}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">{v.price}</p>
                        <p className="text-xs text-white/40">{v.code}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {MOCK_METRICS.map((m) => (
                    <div key={m.label} className="rounded-lg border border-white/5 bg-white/[0.04] p-3">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">{m.label}</p>
                      <p className={`mt-1 text-sm font-bold ${m.tone}`}>{m.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="producto" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-24" aria-label="Funcionalidades">
          <div className="mx-auto mb-16 max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-muted">Producto</p>
            <h2 className="mt-3 font-display text-4xl uppercase sm:text-5xl">
              Una plataforma. <span className="text-white/40">Cada área conectada.</span>
            </h2>
            <p className="mt-4 text-white/60">
              Módulos integrados para una gestión fluida desde la recepción del vehículo hasta la facturación final.
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="glass-card glow-hover rounded-xl p-8 transition-all duration-300">
                <div className="mb-6 flex h-12 w-12 items-center justify-center rounded bg-brand/10">
                  <f.icon className="h-6 w-6 text-brand-muted" aria-hidden />
                </div>
                <h3 className="font-display text-lg uppercase tracking-wide">{f.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/55">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-white/5 bg-white/[0.02]" aria-label="Confianza y cumplimiento">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 lg:grid-cols-3">
            {TRUST.map((b) => (
              <div key={b.title} className="flex gap-4">
                <b.icon className="mt-1 h-6 w-6 shrink-0 text-brand-muted" aria-hidden />
                <div>
                  <h3 className="text-lg font-bold">{b.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/55">{b.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="precios" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-24" aria-label="Precios">
          <div className="mx-auto mb-16 max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-muted">Precios</p>
            <h2 className="mt-3 font-display text-4xl uppercase sm:text-5xl">Planes simples</h2>
            <p className="mt-4 text-white/60">Sin sorpresas. Escala cuando tu concesionario crezca.</p>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            {PRICING.map((p) => (
              <article
                key={p.name}
                className={`relative rounded-xl border p-8 ${
                  p.featured
                    ? "glass-card border-brand shadow-[0_0_30px_oklch(0.61_0.19_225/0.2)]"
                    : "glass-card"
                }`}
              >
                {p.featured ? (
                  <p className="absolute -top-3 left-8 rounded-full bg-brand px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-brand-foreground">
                    Recomendado
                  </p>
                ) : null}
                <h3 className="text-sm font-bold uppercase tracking-widest text-white/50">{p.name}</h3>
                <p className="mt-4 font-display text-4xl">
                  {p.price} <span className="font-body text-base text-white/40">{p.period}</span>
                </p>
                <p className="mt-3 text-sm text-white/55">{p.text}</p>
                <ul className="mt-8 space-y-3">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-white/75">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-muted" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
                <Button
                  asChild
                  variant={p.featured ? "default" : "outline"}
                  className={`mt-10 w-full ${
                    p.featured
                      ? "bg-brand text-brand-foreground hover:bg-brand/90"
                      : "border-white/15 bg-transparent text-white hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Link href="/contacto">Solicitar demo</Link>
                </Button>
              </article>
            ))}
          </div>
        </section>

        <section id="equipo" className="relative overflow-hidden border-t border-white/10" aria-label="Agendar demo">
          <div className="glow absolute inset-0" aria-hidden />
          <div className="relative mx-auto max-w-4xl px-4 py-24 text-center">
            <h2 className="font-display text-4xl uppercase sm:text-5xl">Tu próximo auto vendido empieza aquí</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/60">
              Cuéntanos de tu concesionario y agenda una demo guiada con nuestro equipo.
            </p>
            <Button asChild size="lg" className="mt-10 bg-brand text-brand-foreground shadow-[0_0_20px_oklch(0.61_0.19_225/0.35)] hover:bg-brand/90">
              <Link href="/contacto">Agendar demo <ArrowRight aria-hidden /></Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/5 bg-black/30">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 py-12 text-sm text-white/40 md:flex-row">
          <p className="flex items-center gap-2">
            <Car className="h-4 w-4 text-brand-muted" aria-hidden />
            <span className="font-display uppercase tracking-wider text-white/70">Autiva</span>
          </p>
          <nav className="flex flex-wrap justify-center gap-6 text-xs font-bold uppercase tracking-widest" aria-label="Pie de página">
            <a href="#producto" className="transition-colors hover:text-white">Producto</a>
            <a href="#precios" className="transition-colors hover:text-white">Precios</a>
            <Link href="/contacto" className="transition-colors hover:text-white">Contacto</Link>
            <Link href="/login" className="transition-colors hover:text-white">Acceso</Link>
          </nav>
          <p className="text-center text-xs md:text-right">
            © {new Date().getFullYear()} Autiva · Hecho para concesionarios en República Dominicana
          </p>
        </div>
      </footer>
    </div>
  );
}
