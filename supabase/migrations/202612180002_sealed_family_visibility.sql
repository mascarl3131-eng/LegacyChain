-- Requires the family spaces, message storage, unlock year and video migrations.
alter policy "Family members can read family messages" on public.family_messages
  using (
    public.is_family_member(family_id)
    and (author_id = (select auth.uid()) or unlock_year is null or unlock_year <= extract(year from now() at time zone 'UTC')::integer)
  );

-- ChainTab uploads before saving the message and removes failed uploads.
-- Checking for an orphan requires seeing sealed references too, so do this
-- narrow check outside message RLS and only for the caller's own uploads.
create schema if not exists private;
create or replace function private.is_unattached_family_upload(object_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members member
    where member.user_id = (select auth.uid())
      and member.family_id::text = split_part(object_path, '/', 1)
      and member.user_id::text = split_part(object_path, '/', 2)
      and not exists (
        select 1 from public.family_messages msg
        where msg.family_id = member.family_id
          and object_path in (msg.photo_path, msg.audio_path, msg.video_path)
      )
  );
$$;
revoke all on function private.is_unattached_family_upload(text) from public, anon;
grant execute on function private.is_unattached_family_upload(text) to authenticated;

-- This subquery runs as the caller, so family membership, authorship and the unlock year
-- are enforced by family_messages RLS. Older videos may occupy audio_path.
alter policy "Family members can read family media" on storage.objects
  using (
    bucket_id = 'family-media'
    and (
      exists (
        select 1 from public.family_messages msg
        where msg.family_id::text = split_part(storage.objects.name, '/', 1)
          and msg.author_id::text = split_part(storage.objects.name, '/', 2)
          and storage.objects.name in (msg.photo_path, msg.audio_path, msg.video_path)
      )
      or private.is_unattached_family_upload(storage.objects.name)
    )
  );
