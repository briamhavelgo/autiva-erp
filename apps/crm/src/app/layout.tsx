import type { Metadata } from "next";
import { Toaster } from "@autiva/ui/components";
import { Providers } from "@/components/providers";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Autiva CRM | Autiva SaaS",
  description: "Pipeline de ventas y seguimiento de leads para concesionarios en RD"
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
