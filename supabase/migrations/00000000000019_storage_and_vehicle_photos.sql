-- 19_storage_and_vehicle_photos.sql
-- Configuración de buckets de Supabase Storage y políticas RLS multi-tenant,
-- además de agregar la columna photos a la tabla vehicles.

-- 1. Agregar columna photos a la tabla public.vehicles
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS photos text[] NOT NULL DEFAULT '{}';

-- 2. Asegurar la creación de los buckets de almacenamiento
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('vehicle-photos', 'vehicle-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/jpg']),
  ('documents', 'documents', true, 10485760, NULL)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Limpiar políticas previas si existen
DROP POLICY IF EXISTS "Public read storage policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage insert policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage update policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage delete policy" ON storage.objects;

-- 4. Crear políticas RLS en storage.objects
CREATE POLICY "Public read storage policy"
ON storage.objects FOR SELECT
USING (bucket_id IN ('vehicle-photos', 'documents'));

CREATE POLICY "Tenant storage insert policy"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id IN ('vehicle-photos', 'documents')
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant storage update policy"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id IN ('vehicle-photos', 'documents')
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
)
WITH CHECK (
  bucket_id IN ('vehicle-photos', 'documents')
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant storage delete policy"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id IN ('vehicle-photos', 'documents')
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);
