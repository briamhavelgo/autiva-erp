import type { Metadata } from "next";
import { OfflineApp } from "./offline-app";

export const metadata: Metadata = { title: "Sin conexión | Autiva ERP" };

export default function OfflinePage() {
  return <OfflineApp />;
}
