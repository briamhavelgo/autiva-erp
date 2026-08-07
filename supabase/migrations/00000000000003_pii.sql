-- =====================================================================
-- 03_pii.sql — PII: cifrado AES-256-GCM en la capa de aplicación.
-- La DB NUNCA ve el texto plano de Cédula/RNC. Guarda ciphertext + hash.
--   cedula_enc  -> "ivB64:tagB64:dataB64" (AES-256-GCM, clave en PII_KEY)
--   cedula_hash -> sha256(normalize(id)) para búsqueda exacta y unicidad.
-- =====================================================================

create or replace function public.pii_normalize(v text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(v, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

create or replace function public.pii_hash(v text)
returns text language sql immutable as $$
  select encode(digest(public.pii_normalize(v), 'sha256'), 'hex');
$$;

comment on function public.pii_hash(text) is
  'Hash determinístico para búsqueda/unicidad de identificadores PII. La misma normalización usa packages/database/src/pii.ts';
