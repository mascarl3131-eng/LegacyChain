alter policy "Public voices are readable" on public.humanity_messages
  using (
    visibility = 'public' and status = 'published'
    and (unlock_year is null or unlock_year <= extract(year from now())::integer)
  );
