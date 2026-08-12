-- 22_split_storage_policies.sql
-- Separar las políticas de storage por bucket para que Supabase Studio las agrupe correctamente en la UI.

-- Limpiar las políticas previas agrupadas
DROP POLICY IF EXISTS "Public read storage policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage insert policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage update policy" ON storage.objects;
DROP POLICY IF EXISTS "Tenant storage delete policy" ON storage.objects;

-- Políticas para el bucket vehicle-photos
CREATE POLICY "Public read vehicle-photos"
ON storage.objects FOR SELECT
USING (bucket_id = 'vehicle-photos');

CREATE POLICY "Tenant insert vehicle-photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'vehicle-photos'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant update vehicle-photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'vehicle-photos'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
)
WITH CHECK (
  bucket_id = 'vehicle-photos'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant delete vehicle-photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'vehicle-photos'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

-- Políticas para el bucket documents
CREATE POLICY "Public read documents"
ON storage.objects FOR SELECT
USING (bucket_id = 'documents');

CREATE POLICY "Tenant insert documents"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'documents'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant update documents"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
)
WITH CHECK (
  bucket_id = 'documents'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);

CREATE POLICY "Tenant delete documents"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = public.current_dealer_id()::text
  )
);
