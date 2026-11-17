drop policy if exists journal_entries_select on public.journal_entries;
create policy journal_entries_select on public.journal_entries
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'finance']))
    )
    or (select public.is_superadmin())
  );

drop policy if exists journal_lines_select on public.journal_lines;
create policy journal_lines_select on public.journal_lines
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'finance']))
    )
    or (select public.is_superadmin())
  );
