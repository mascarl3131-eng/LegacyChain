-- Optional, revocable country-only sharing after a connection has been confirmed. Neither participant can set the other's country.
alter table public.connect_bridges add column owner_country text check (owner_country is null or owner_country ~ '^[A-Z]{2}$');
alter table public.connect_bridges add column peer_country text check (peer_country is null or peer_country ~ '^[A-Z]{2}$');
create or replace function public.connect_operation(p_user uuid,p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  b public.connect_bridges%rowtype;
  other_user uuid;
  r jsonb;
begin
  if p_user is null then return null; end if;
  if p_action='list' then
    delete from public.connect_bridges where state<>'connected' and expires_at<=now() and (owner_id=p_user or peer_id=p_user);
    select coalesce(jsonb_agg(item order by created_at desc),'[]'::jsonb) into r from (
      select b1.created_at, jsonb_build_object(
        'id',b1.id,'state',b1.state,'isOwner',b1.owner_id=p_user,
        'selfLabel',case when b1.owner_id=p_user then b1.owner_label else b1.peer_label end,
        'peerLabel',case when b1.owner_id=p_user then b1.peer_label else b1.owner_label end,
        'expiresAt',b1.expires_at,
        'selfCountry',case when b1.state='connected' then case when b1.owner_id=p_user then b1.owner_country else b1.peer_country end end,
        'peerCountry',case when b1.state='connected' then case when b1.owner_id=p_user then b1.peer_country else b1.owner_country end end,
        'evidence',case when b1.owner_id=p_user or b1.state='connected' then jsonb_build_object('provider',b1.provider,'cm',b1.shared_cm,'segments',b1.segments,'relationship',b1.relationship) else null end,
        'posts',case when b1.state='connected' then coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'mine',a.author_id=p_user,'kind',a.kind,'body',a.body,'createdAt',a.created_at) order by a.created_at) from public.connect_posts a where a.bridge_id=b1.id),'[]'::jsonb) else '[]'::jsonb end
      ) item from public.connect_bridges b1 where b1.owner_id=p_user or b1.peer_id=p_user
      order by b1.created_at desc limit 100
    ) x;
    return r;
  elsif p_action='create' then
    if p->>'consent' is distinct from 'true' then return null; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
    delete from public.connect_bridges where owner_id=p_user and state<>'connected' and expires_at<=now();
    if (select count(*) from public.connect_bridges where owner_id=p_user or peer_id=p_user)>=100 or (select count(*) from public.connect_bridges where owner_id=p_user)>=50 then return null; end if;
    insert into public.connect_bridges(owner_id,owner_label,provider,shared_cm,segments,relationship,token_hash)
      values(p_user,p->>'label',p->>'provider',(p->>'cm')::numeric,(p->>'segments')::integer,p->>'relationship',p->>'hash')
      returning * into b;
    return jsonb_build_object('id',b.id);
  elsif p_action='accept' then
    if p->>'consent' is distinct from 'true' then return null; end if;
    select * into b from public.connect_bridges where token_hash=p->>'hash' and state='invited' and expires_at>now() for update;
    if not found or b.owner_id=p_user then return null; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(b.owner_id,p_user)::text||greatest(b.owner_id,p_user)::text,1));
    if exists(select 1 from public.connect_blocks where (blocker_id=b.owner_id and blocked_id=p_user) or (blocker_id=p_user and blocked_id=b.owner_id)) then return null; end if;
    if exists(select 1 from public.connect_bridges where peer_id is not null and least(owner_id,peer_id)=least(b.owner_id,p_user) and greatest(owner_id,peer_id)=greatest(b.owner_id,p_user)) then return null; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
    if (select count(*) from public.connect_bridges where (owner_id=p_user or peer_id=p_user) and (state='connected' or expires_at>now()))>=100 then return null; end if;
    update public.connect_bridges set peer_id=p_user,peer_label=p->>'label',state='pending',token_hash=null,peer_consented_at=now(),expires_at=now()+interval '7 days' where id=b.id;
    return jsonb_build_object('id',b.id);
  end if;
  select * into b from public.connect_bridges where id=(p->>'id')::uuid and (owner_id=p_user or peer_id=p_user) and (state='connected' or expires_at>now()) for update;
  if not found then return null; end if;
  if p_action='confirm' then
    if b.owner_id<>p_user or b.state<>'pending' or p->>'consent' is distinct from 'true' then return null; end if;
    update public.connect_bridges set state='connected',connected_at=now() where id=b.id;
  elsif p_action='shareCountry' then
    if b.state<>'connected' or p->>'consent' is distinct from 'true' or (p->>'country' is not null and p->>'country' !~ '^[A-Z]{2}$') then return null; end if;
    if b.owner_id=p_user then update public.connect_bridges set owner_country=p->>'country' where id=b.id;
    else update public.connect_bridges set peer_country=p->>'country' where id=b.id; end if;
  elsif p_action='revoke' or p_action='block' then
    other_user:=case when b.owner_id=p_user then b.peer_id else b.owner_id end;
    if p_action='block' and other_user is not null then
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(p_user,other_user)::text||greatest(p_user,other_user)::text,1));
      insert into public.connect_blocks values(p_user,other_user) on conflict do nothing;
    end if;
    delete from public.connect_bridges where id=b.id;
  elsif p_action='post' then
    if b.state<>'connected' or (select count(*) from public.connect_posts where bridge_id=b.id)>=100 then return null; end if;
    if p->>'kind'='photo' and (select count(*) from public.connect_posts where bridge_id=b.id and kind='photo')>=20 then return null; end if;
    insert into public.connect_posts(bridge_id,author_id,kind,body,photo) values(b.id,p_user,p->>'kind',p->>'body',p->>'photo');
  elsif p_action='getPhoto' then
    if b.state<>'connected' then return null; end if;
    select jsonb_build_object('photo',photo) into r from public.connect_posts where id=(p->>'postId')::uuid and bridge_id=b.id and kind='photo';
    return r;
  elsif p_action='deletePost' then
    if b.state<>'connected' then return null; end if;
    delete from public.connect_posts where id=(p->>'postId')::uuid and bridge_id=b.id and author_id=p_user;
    if not found then return null; end if;
  else return null;
  end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.connect_operation(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.connect_operation(uuid,text,jsonb) to service_role;
