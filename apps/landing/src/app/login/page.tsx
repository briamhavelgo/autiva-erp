import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Acceso | Autiva" };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#070b12] p-4 text-white">
      <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0b1120]/80 p-6 shadow-2xl">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-brand-muted" />
          <p className="text-sm font-semibold uppercase tracking-wider text-white/70">Acceso administrativo</p>
        </div>
        <p className="mt-1 text-xs text-white/40">Solo para el equipo de Autiva.</p>
        <div className="mt-6">
          <LoginForm />
        </div>
        <Link href="/" className="mt-6 flex items-center gap-1.5 text-xs text-white/40 transition-colors hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Volver al sitio
        </Link>
      </div>
    </div>
  );
}
