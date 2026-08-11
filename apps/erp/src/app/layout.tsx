import type { Metadata } from "next";
import { Toaster } from "@autiva/ui/components";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autiva ERP | Autiva SaaS",
  description: "ERP transaccional para concesionarios de vehículos en RD"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className="h-screen overflow-hidden">
      <body className="h-full antialiased">
        <Providers>
          {children}
          <Toaster position="top-right" />
        </Providers>
      </body>
    </html>
  );
}
