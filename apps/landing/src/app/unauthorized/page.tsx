import Link from "next/link";
import type { Metadata } from "next";
import { Lock } from "lucide-react";

export const metadata: Metadata = { title: "Sin acceso | Autiva" };

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#070b12] p-4 text-white">
      <Lock className="h-10 w-10 text-brand-muted" />
      <h1 className="mt-4 text-xl font-bold">No tienes acceso</h1>
      <p className="mt-1 text-sm text-white/50">Esta sección es exclusiva para administradores de Autiva.</p>
      <Link href="/" className="mt-6 text-sm text-brand-muted underline underline-offset-4 hover:text-white">
        Volver al sitio
      </Link>
    </div>
  );
}
