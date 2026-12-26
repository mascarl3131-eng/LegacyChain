-- One explicitly published canvas per family. Private device drawings are never
-- uploaded by a migration, background sync, or ordinary local autosave.
create table public.family_murals (
  family_id uuid primary key references public.families(id) on delete cascade,
  png text not null check (
    char_length(png) between 34 and 2800000 and
    left(png,32) = 'data:image/png;base64,iVBORw0KGg'
  ),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.family_murals enable row level security;
revoke all on public.family_murals from public, anon, authenticated;
grant select, insert, update, delete on public.family_murals to service_role;
grant select on public.premium_entitlements to service_role;

-- Only the authenticated server may supply p_user (verified access token)
-- or p_founder (confirmed configured founder identity). The service role
-- cannot accidentally read another family's mural via this RPC.
create function public.family_mural_operation(
  p_user uuid, p_family uuid, p_founder boolean,
  p_write boolean, p_expected uuid, p_png text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved public.family_murals%rowtype;
begin
  if p_user is null or p_family is null or p_write is null then
    return jsonb_build_object('status','forbidden');
  end if;
  perform 1 from public.family_members where family_id=p_family and user_id=p_user for key share;
  if not found then return jsonb_build_object('status','forbidden'); end if;
  if p_founder is distinct from true and not exists (
    select 1 from public.premium_entitlements
    where user_id=p_user and product_code='legacychain_lifetime' and status='active'
  ) then
    return jsonb_build_object('status','premium');
  end if;
  if not p_write then
    select * into saved from public.family_murals where family_id=p_family;
    if not found then return jsonb_build_object('status','ok','mural',null); end if;
  else
    if p_png is null or char_length(p_png) not between 34 and 2800000
      or left(p_png,32) <> 'data:image/png;base64,iVBORw0KGg' then
      return jsonb_build_object('status','invalid');
    end if;
    if p_expected is null then
      insert into public.family_murals(family_id,png,updated_by)
        values(p_family,p_png,p_user) on conflict(family_id) do nothing
        returning * into saved;
    else
      update public.family_murals set png=p_png, revision=gen_random_uuid(),
        updated_at=clock_timestamp(), updated_by=p_user
      where family_id=p_family and revision=p_expected
        returning * into saved;
    end if;
    if not found then return jsonb_build_object('status','conflict'); end if;
  end if;
  return jsonb_build_object('status','ok','mural',jsonb_build_object(
    'png',saved.png,'revision',saved.revision,'updatedAt',saved.updated_at
  ));
end;
$$;
revoke all on function public.family_mural_operation(uuid,uuid,boolean,boolean,uuid,text)
  from public, anon, authenticated;
grant execute on function public.family_mural_operation(uuid,uuid,boolean,boolean,uuid,text) to service_role;
