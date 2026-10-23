-- =====================================================================
-- Wizard de setup del concesionario
-- Los dealers nuevos quedan pendientes hasta que el owner complete el
-- wizard; los existentes se marcan completos para no bloquearlos.
-- =====================================================================

alter table public.dealers
  add column setup_completed_at timestamptz;

update public.dealers
set setup_completed_at = now()
where setup_completed_at is null;

comment on column public.dealers.setup_completed_at is
  'NULL = el owner debe completar /setup antes de operar; los dealers previos a este wizard quedan marcados.';

-- La versión de 2 argumentos de la migración 02 quedó ambigua con la de 10
-- (las llamadas con p_name/p_slug no sabían cuál elegir). Se elimina.
drop function if exists public.create_dealer(text, text);

-- El autoservicio de /setup recoge todos los datos y se considera completo.
CREATE OR REPLACE FUNCTION public.create_dealer(
  p_name text,
  p_slug text,
  p_legal_name text DEFAULT NULL,
  p_issuer_document_type text DEFAULT 'rnc',
  p_issuer_document text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_logo_url text DEFAULT NULL,
  p_theme_color text DEFAULT 'sky'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d uuid;
  v_clean_slug text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'auth required';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND dealer_id IS NOT NULL) THEN
    RAISE EXCEPTION 'already has a dealer';
  END IF;

  v_clean_slug := lower(regexp_replace(p_slug, '[^a-z0-9-]', '', 'g'));
  IF v_clean_slug = '' OR length(v_clean_slug) < 3 THEN
    v_clean_slug := 'dealer-' || substr(md5(random()::text), 1, 6);
  END IF;

  INSERT INTO public.dealers (
    name,
    slug,
    legal_name,
    rnc,
    issuer_document_type,
    issuer_document,
    phone,
    email,
    address,
    logo_url,
    theme_color,
    status,
    setup_completed_at
  )
  VALUES (
    p_name,
    v_clean_slug,
    p_legal_name,
    CASE WHEN p_issuer_document_type = 'rnc' THEN p_issuer_document ELSE NULL END,
    coalesce(p_issuer_document_type, 'rnc'),
    p_issuer_document,
    p_phone,
    p_email,
    p_address,
    p_logo_url,
    coalesce(p_theme_color, 'sky'),
    'active',
    CASE
      WHEN nullif(btrim(coalesce(p_legal_name, '')), '') IS NOT NULL
        AND nullif(btrim(coalesce(p_issuer_document, '')), '') IS NOT NULL
      THEN now()
      ELSE NULL
    END
  )
  RETURNING id INTO d;

  -- Establecer bypass del trigger (true = is_local, limitado a la transacción actual)
  PERFORM set_config('autiva.bypass_profile_trigger', 'true', true);

  UPDATE public.profiles SET dealer_id = d, role = 'owner' WHERE id = auth.uid();

  INSERT INTO public.branches (dealer_id, name, is_main, address, phone)
  VALUES (d, 'Sede Principal', true, p_address, p_phone);

  INSERT INTO public.ncf_sequences (dealer_id, ncf_type, prefix)
  VALUES
    (d, 'B01', 'B01'),
    (d, 'B02', 'B02'),
    (d, 'B14', 'B14'),
    (d, 'B15', 'B15');

  RETURN d;
END;
$$;
