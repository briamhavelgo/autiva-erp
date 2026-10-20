-- =====================================================================
-- Governance guard: only a superadmin can transfer/remove the owner role.
-- Owner/admin can still manage non-owner roles and recruit an owner when
-- the dealer has no owner yet.
-- =====================================================================

create or replace function public.check_profile_update_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = old.role
     and new.dealer_id is not distinct from old.dealer_id
     and new.is_active = old.is_active then
    return new;
  end if;

  if current_setting('autiva.bypass_profile_trigger', true) = 'true' then
    return new;
  end if;

  if public.is_superadmin() then
    return new;
  end if;

  -- Ownership transfer is a superadmin operation. The only exception is
  -- recruiting the first owner for a dealer that has none yet.
  if (old.role = 'owner' or new.role = 'owner')
     and not (old.dealer_id is null and new.role = 'owner') then
    raise exception 'Solo superadmin puede transferir o retirar el rol owner.'
      using errcode = '42501';
  end if;

  if public.has_role(array['owner', 'admin'])
     and (old.dealer_id is null or old.dealer_id = public.current_dealer_id())
     and new.dealer_id is not distinct from public.current_dealer_id() then
    return new;
  end if;

  raise exception 'No tienes permisos para cambiar el rol, dealer_id o estado de este usuario.';
end;
$$;

comment on function public.check_profile_update_privileges() is
  'Protects role/dealer/is_active changes; owner transfer requires superadmin.';
