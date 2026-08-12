-- 20_dealer_logo_and_theme.sql
-- Adición de columnas logo_url y theme_color a public.dealers,
-- y actualización de la función public.create_dealer para recibir los datos iniciales completos.

ALTER TABLE public.dealers
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS theme_color text NOT NULL DEFAULT 'sky';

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
    status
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
    'active'
  )
  RETURNING id INTO d;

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
