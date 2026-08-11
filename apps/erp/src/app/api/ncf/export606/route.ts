import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer } from "@autiva/auth";

/**
 * Este endpoint se conserva por compatibilidad, pero no representa un archivo
 * oficial DGII. La exportación 606/607 requiere el formato validado antes de
 * habilitarse para usuarios.
 */
export async function GET(_req: NextRequest) {
  await requireActiveDealer();
  return new NextResponse("La exportación DGII 606/607 todavía no está habilitada.", { status: 501 });
}
