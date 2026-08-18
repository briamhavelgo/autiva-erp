-- 24_user_avatars.sql
-- Adición de columna avatar_url a la tabla profiles y creación del bucket avatars con políticas RLS

-- 1. Agregar columna avatar_url a profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;

-- 2. Crear bucket de avatares de usuario si no existe
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  3145728, -- 3 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Limpiar políticas previas para avatars si existen
DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
DROP POLICY IF EXISTS "User insert avatars" ON storage.objects;
DROP POLICY IF EXISTS "User update avatars" ON storage.objects;
DROP POLICY IF EXISTS "User delete avatars" ON storage.objects;

-- 4. Crear políticas RLS en storage.objects para el bucket avatars
CREATE POLICY "Public read avatars"
ON storage.objects FOR SELECT
USING (bucket_id = 'avatars');

CREATE POLICY "User insert avatars"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'avatars'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = auth.uid()::text
  )
);

CREATE POLICY "User update avatars"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = auth.uid()::text
  )
)
WITH CHECK (
  bucket_id = 'avatars'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = auth.uid()::text
  )
);

CREATE POLICY "User delete avatars"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND (
    public.is_superadmin()
    OR (storage.foldername(name))[1] = auth.uid()::text
  )
);
