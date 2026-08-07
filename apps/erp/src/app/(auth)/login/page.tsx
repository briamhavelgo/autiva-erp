import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Iniciar sesión | Autiva" };

export default function LoginPage() {
  redirect(`${process.env.NEXT_PUBLIC_LANDING_URL ?? ""}/login`);
}
