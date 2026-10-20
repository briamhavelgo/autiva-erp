#!/usr/bin/env node
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dryRun = process.argv.includes("--dry-run");

if (!url || !key) {
  console.error("Faltan SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

const { data: dealers, error } = await supabase
  .from("dealers")
  .select("id, logo_url")
  .like("logo_url", "%/documents/%");
if (error) throw error;

let migrated = 0;
for (const dealer of dealers ?? []) {
  const sourcePath = dealer.logo_url?.match(/\/documents\/(.+)$/)?.[1];
  if (!sourcePath) continue;

  const fileName = sourcePath.split("/").pop() ?? "logo";
  const destination = `${dealer.id}/logos/${fileName}`;

  if (dryRun) {
    console.log(`[dry-run] ${sourcePath} -> brand-assets/${destination}`);
    continue;
  }

  const { data: file, error: downloadError } = await supabase.storage.from("documents").download(sourcePath);
  if (downloadError || !file) {
    console.error(`No se pudo descargar ${sourcePath}: ${downloadError?.message ?? "archivo vacío"}`);
    continue;
  }

  const { error: uploadError } = await supabase.storage.from("brand-assets").upload(destination, file, {
    contentType: file.type || "application/octet-stream",
    upsert: true
  });
  if (uploadError) {
    console.error(`No se pudo subir ${destination}: ${uploadError.message}`);
    continue;
  }

  const { data: publicUrl } = supabase.storage.from("brand-assets").getPublicUrl(destination);
  const { error: updateError } = await supabase.from("dealers").update({ logo_url: publicUrl.publicUrl }).eq("id", dealer.id);
  if (updateError) {
    console.error(`No se pudo actualizar el dealer ${dealer.id}: ${updateError.message}`);
    continue;
  }

  migrated += 1;
  console.log(`Migrado ${sourcePath} -> ${destination}`);
}

console.log(`Listo: ${migrated} logo(s) migrados${dryRun ? " (dry-run)" : ""}.`);
