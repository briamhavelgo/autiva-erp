import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Car } from "lucide-react";
import { DemoForm } from "./form";

export const metadata: Metadata = { title: "Solicitar demo" };

export default function ContactoPage() {
  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#070b12] text-white">
      <div className="grid-lines absolute inset-0 pointer-events-none" />
      <div className="glow absolute -top-32 left-1/2 h-[360px] w-[640px] -translate-x-1/2 pointer-events-none" />
      <div className="relative mx-auto flex min-h-screen max-w-xl flex-col px-4 py-10">
        <Link href="/" className="flex items-center gap-2 text-sm text-white/60 transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Volver al inicio
        </Link>
        <div className="mt-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded bg-brand text-brand-foreground">
            <Car className="h-6 w-6" />
          </div>
          <span className="font-display text-2xl uppercase tracking-wide">Autiva</span>
        </div>
        <h1 className="mt-8 font-display text-4xl uppercase leading-none sm:text-5xl">
          Agenda tu demo
        </h1>
        <p className="mt-3 text-white/60">
          Cuéntanos sobre tu concesionario y un asesor te contactará para guiarte por Autiva.
        </p>
        <div className="mt-8 rounded-xl border border-white/15 bg-[#0b1120]/80 p-6 shadow-2xl backdrop-blur">
          <DemoForm />
        </div>
      </div>
    </div>
  );
}
