import type { Metadata } from "next";
import { Toaster } from "@eltanque/ui/components";
import { Providers } from "@/components/providers";
import { display, body } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autiva | ERP para concesionarios en RD",
  description: "El Tanque SaaS — Plataforma operativa, CRM y ventas para concesionarios de vehículos en República Dominicana"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <body className="min-h-screen bg-background font-body text-foreground antialiased">
        <Providers>
          {children}
          <Toaster position="top-right" />
        </Providers>
      </body>
    </html>
  );
}
