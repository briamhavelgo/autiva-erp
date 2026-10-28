import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Toaster } from "@autiva/ui/components";
import { Providers } from "@/components/providers";
import { display, body } from "./fonts";
import "./globals.css";

export const dynamic = "force-dynamic";

const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(landingUrl),
  title: {
    default: "Autiva | ERP y CRM para concesionarios en RD",
    template: "%s | Autiva"
  },
  description:
    "Autiva integra inventario, ventas con financiamiento, taller, CRM y emisión de NCF conforme a DGII para concesionarios de vehículos en República Dominicana. De la puja a la entrega, en un solo sistema.",
  keywords: [
    "ERP concesionarios",
    "software concesionario RD",
    "CRM ventas de vehículos",
    "NCF DGII",
    "inventario de vehículos",
    "República Dominicana"
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_DO",
    url: "/",
    siteName: "Autiva",
    title: "Autiva | ERP y CRM para concesionarios en RD",
    description:
      "Inventario, ventas, taller, CRM y NCF en un solo sistema, hecho para concesionarios dominicanos."
  },
  twitter: {
    card: "summary_large_image",
    title: "Autiva | ERP y CRM para concesionarios en RD",
    description:
      "Inventario, ventas, taller, CRM y NCF en un solo sistema, hecho para concesionarios dominicanos."
  },
  robots: { index: true, follow: true }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <body className="min-h-screen bg-background font-body text-foreground antialiased">
        <Providers>
          {children}
          <Toaster position="top-right" />
        </Providers>
        <Analytics />
      </body>
    </html>
  );
}
