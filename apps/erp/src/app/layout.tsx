import type { Metadata } from "next";
import { Toaster } from "@eltanque/ui/components";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autiva ERP | El Tanque SaaS",
  description: "ERP transaccional para concesionarios de vehículos en RD"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Providers>
          {children}
          <Toaster position="top-right" />
        </Providers>
      </body>
    </html>
  );
}
