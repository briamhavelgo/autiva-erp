create unique index journal_entries_single_opening_per_dealer
  on public.journal_entries (dealer_id)
  where source_type in ('opening', 'opening_import') and reversal_of is null;
