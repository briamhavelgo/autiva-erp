import type { Metadata, Viewport } from "next";
import { Toaster } from "@autiva/ui/components";
import { Providers } from "@/components/providers";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autiva ERP | Autiva SaaS",
  description: "ERP transaccional para concesionarios de vehículos en RD",
  applicationName: "Autiva ERP",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Autiva ERP" },
  icons: { apple: "/icons/apple-touch-icon.png" }
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0ea5e9" },
    { media: "(prefers-color-scheme: dark)", color: "#070b12" }
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <Providers>
          {children}
          <Toaster position="top-right" />
        </Providers>
        <PwaRegister />
      </body>
    </html>
  );
}
