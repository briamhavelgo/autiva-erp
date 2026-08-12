-- 21_fix_setup_trigger_bypass.sql
-- Soluciona el problema de que un nuevo usuario no podía crearse a sí mismo como 'owner'
-- al crear su propio concesionario porque el trigger enforce_profile_update_privileges bloqueaba la operación.

-- 1. Modificar el trigger para permitir el bypass si la variable de sesión está configurada.
CREATE OR REPLACE FUNCTION public.check_profile_update_privileges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Si no cambió ninguno de los campos sensibles, dejamos pasar
  if new.role = old.role and new.dealer_id is not distinct from old.dealer_id and new.is_active = old.is_active then
    return new;
  end if;

  -- NUEVO: Bypass para operaciones internas confiables (ej. create_dealer)
  if current_setting('autiva.bypass_profile_trigger', true) = 'true' then
    return new;
  end if;

  -- Si cambió campos sensibles, debe ser superadmin o un owner/admin del dealer (y que no esté alterando a un usuario de otro dealer)
  if public.is_superadmin() then
    return new;
  end if;

  -- Owner/admin del dealer: puede reclutar usuarios sin dealer (reclama
  -- perfil nuevo con dealer_id NULL) y gestionar usuarios de su dealer.
  if public.has_role(array['owner', 'admin'])
     and (old.dealer_id is null or old.dealer_id = public.current_dealer_id())
     and new.dealer_id is not distinct from public.current_dealer_id() then
    return new;
  end if;

  raise exception 'No tienes permisos para cambiar el rol, dealer_id o estado de este usuario.';
END;
$$;

-- 2. Actualizar create_dealer para configurar la variable de sesión y permitir el update del perfil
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
