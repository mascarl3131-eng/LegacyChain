-- Family books are served exclusively by /api/family-books, which checks
-- both the current entitlement and membership before reading or writing.
drop policy if exists "Family members can read family books" on public.family_books;
revoke all on public.family_books from public, anon, authenticated;
grant select, insert, update on public.family_books to service_role;

-- The existing entitlement SELECT policy limits events to the owner.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'premium_entitlements')
  then
    alter publication supabase_realtime add table public.premium_entitlements;
  end if;
end $$;
