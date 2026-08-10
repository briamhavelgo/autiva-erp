import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "@autiva/database";
import { verifyCustomerDocuments } from "@/lib/document-verification";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || received !== expected) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const supabase = createClient(supabaseUrl(), process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
  const { data: customers, error } = await supabase
    .from("customers")
    .select("id")
    .or("and(cedula_enc.not.is.null,cedula_verified.eq.false),and(rnc_enc.not.is.null,rnc_verified.eq.false)")
    .limit(100);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results = [];
  for (const customer of customers ?? []) {
    try {
      results.push(await verifyCustomerDocuments(supabase, customer.id));
    } catch (customerError) {
      results.push({ customerId: customer.id, error: customerError instanceof Error ? customerError.message : "Verification failed" });
    }
  }
  return NextResponse.json({ processed: results.length, results });
}
