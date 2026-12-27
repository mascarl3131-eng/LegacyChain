-- Individual artwork posts, explicit publication only. No existing mural is
-- migrated or made public, and the API never exposes another family's images.
create table public.family_artworks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  title text not null check (char_length(title) between 1 and 100),
  png text not null check (char_length(png) between 34 and 1400000 and left(png,32)='data:image/png;base64,iVBORw0KGg'),
  created_at timestamptz not null default now(),
  unique(family_id,id)
);
create index family_artworks_feed_idx on public.family_artworks(family_id,created_at desc,id desc);
create index family_artworks_author_idx on public.family_artworks(family_id,author_id);
create table public.family_artwork_likes (
  family_id uuid not null,
  artwork_id uuid not null,
  user_id uuid not null,
  primary key(family_id,artwork_id,user_id),
  foreign key(family_id,artwork_id) references public.family_artworks(family_id,id) on delete cascade,
  foreign key(family_id,user_id) references public.family_members(family_id,user_id) on delete cascade
);
create index family_artwork_likes_member_idx on public.family_artwork_likes(family_id,user_id);
alter table public.family_artworks enable row level security;
alter table public.family_artwork_likes enable row level security;
revoke all on public.family_artworks,public.family_artwork_likes from public,anon,authenticated;
grant select,insert,delete on public.family_artworks,public.family_artwork_likes to service_role;

-- Only the server can call this function, passing identity from a verified JWT.
-- Membership is checked under the same transaction for every metadata/image/
-- like/delete operation; a revoked member cannot fetch even a known image ID.
create function public.family_artwork_operation(
  p_user uuid,p_family uuid,p_founder boolean,p_action text,p_artwork uuid,
  p_title text,p_author_name text,p_png text,p_liked boolean,p_page integer
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  artwork public.family_artworks%rowtype;
  result jsonb;
  total bigint;
begin
  if p_user is null or p_family is null then return jsonb_build_object('status','forbidden'); end if;
  perform 1 from public.family_members where family_id=p_family and user_id=p_user for key share;
  if not found then return jsonb_build_object('status','forbidden'); end if;
  if p_action='list' then
    if p_page is null or p_page not between 0 and 10 then return jsonb_build_object('status','invalid'); end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'title',a.title,'authorName',a.author_name,'createdAt',a.created_at,
      'own',a.author_id=p_user,
      'likes',(select count(*) from public.family_artwork_likes l where l.family_id=p_family and l.artwork_id=a.id),
      'liked',exists(select 1 from public.family_artwork_likes l where l.family_id=p_family and l.artwork_id=a.id and l.user_id=p_user)
    ) order by a.created_at desc,a.id desc),'[]'::jsonb) into result
    from (select id,title,author_name,created_at,author_id from public.family_artworks
          where family_id=p_family order by created_at desc,id desc limit 12 offset p_page*12) a;
    select count(*) into total from public.family_artworks where family_id=p_family;
    return jsonb_build_object('status','ok','artworks',result,'hasMore',total>(p_page+1)*12);
  elsif p_action='create' then
    if p_founder is distinct from true and not exists(
      select 1 from public.premium_entitlements where user_id=p_user and product_code='legacychain_lifetime' and status='active'
    ) then return jsonb_build_object('status','premium'); end if;
    if p_title is null or char_length(btrim(p_title)) not between 1 and 100
      or p_author_name is null or char_length(btrim(p_author_name)) not between 1 and 80
      or p_png is null or char_length(p_png) not between 34 and 1400000
      or left(p_png,32)<>'data:image/png;base64,iVBORw0KGg' then
      return jsonb_build_object('status','invalid');
    end if;
    -- Serialize quotas per family, not globally. A retry cannot exceed limits.
    perform pg_advisory_xact_lock(hashtextextended(p_family::text,0));
    if (select count(*) from public.family_artworks where family_id=p_family)>=120
      or (select count(*) from public.family_artworks where family_id=p_family and author_id=p_user)>=30
    then return jsonb_build_object('status','limit'); end if;
    insert into public.family_artworks(family_id,author_id,title,author_name,png)
      values(p_family,p_user,btrim(p_title),btrim(p_author_name),p_png) returning * into artwork;
    return jsonb_build_object('status','ok','id',artwork.id);
  elsif p_action in ('get','like','delete') then
    if p_artwork is null then return jsonb_build_object('status','invalid'); end if;
    select * into artwork from public.family_artworks where family_id=p_family and id=p_artwork;
    if not found then return jsonb_build_object('status','not_found'); end if;
    if p_action='get' then return jsonb_build_object('status','ok','png',artwork.png); end if;
    if p_action='delete' then
      if artwork.author_id<>p_user then return jsonb_build_object('status','forbidden'); end if;
      delete from public.family_artworks where family_id=p_family and id=p_artwork and author_id=p_user;
      return jsonb_build_object('status','ok');
    end if;
    if p_liked is null then return jsonb_build_object('status','invalid'); end if;
    if p_liked then
      insert into public.family_artwork_likes(family_id,artwork_id,user_id) values(p_family,p_artwork,p_user) on conflict do nothing;
    else
      delete from public.family_artwork_likes where family_id=p_family and artwork_id=p_artwork and user_id=p_user;
    end if;
    return jsonb_build_object('status','ok','liked',p_liked,'likes',(select count(*) from public.family_artwork_likes where family_id=p_family and artwork_id=p_artwork));
  end if;
  return jsonb_build_object('status','invalid');
end;
$$;
revoke all on function public.family_artwork_operation(uuid,uuid,boolean,text,uuid,text,text,text,boolean,integer) from public,anon,authenticated;
grant execute on function public.family_artwork_operation(uuid,uuid,boolean,text,uuid,text,text,text,boolean,integer) to service_role;
