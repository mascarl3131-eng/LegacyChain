-- Only the server may reserve checkout or reconcile signed Stripe events.
create table public.premium_checkouts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempt uuid not null default gen_random_uuid(),
  session_id text unique
);
create table public.premium_purchases (
  session_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_id text,
  purchased_at timestamptz not null,
  status text not null check (status in ('active','refunded','revoked'))
);
create index premium_purchases_buyer on public.premium_purchases(user_id, purchased_at desc);
alter table public.premium_checkouts enable row level security;
alter table public.premium_purchases enable row level security;
revoke all on public.premium_checkouts, public.premium_purchases from public, anon, authenticated;
grant select,insert,update,delete on public.premium_checkouts to service_role;
grant select,insert,update on public.premium_purchases to service_role;

-- Import the prior entitlement lazily under the same lock, including payments
-- received by the currently deployed app before the new webhook goes live.
create function public.record_premium_purchase(
  p_user uuid, p_session text, p_customer text, p_purchased timestamptz,
  p_status text, p_won boolean
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  best public.premium_purchases;
  result text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if exists (select from public.premium_entitlements where user_id=p_user
      and (product_code <> 'legacychain_lifetime' or stripe_checkout_session_id is null)) then
    raise exception 'Manual entitlement requires reconciliation';
  end if;
  insert into public.premium_purchases(session_id,user_id,customer_id,purchased_at,status)
    select stripe_checkout_session_id,user_id,stripe_customer_id,purchased_at,status
    from public.premium_entitlements where user_id=p_user
    on conflict (session_id) do nothing;

  insert into public.premium_purchases as old(session_id,user_id,customer_id,purchased_at,status)
    values (p_session,p_user,p_customer,p_purchased,p_status)
    on conflict (session_id) do update set
      status=case
        when old.status='refunded' or excluded.status='refunded' then 'refunded'
        when p_won then 'active'
        when old.status='revoked' or excluded.status='revoked' then 'revoked'
        else 'active' end
    where old.user_id=p_user
    returning status into result;
  if result is null then raise exception 'Payment owner mismatch'; end if;

  select * into strict best from public.premium_purchases where user_id=p_user
    order by (status='active') desc, (status='revoked') desc, purchased_at desc, session_id desc limit 1;
  insert into public.premium_entitlements as current_right
    (user_id,status,product_code,stripe_customer_id,stripe_checkout_session_id,purchased_at)
    values (p_user,best.status,'legacychain_lifetime',best.customer_id,best.session_id,best.purchased_at)
    on conflict (user_id) do update set status=excluded.status,
      stripe_customer_id=excluded.stripe_customer_id, stripe_checkout_session_id=excluded.stripe_checkout_session_id,
      purchased_at=excluded.purchased_at, updated_at=now()
    where (current_right.status,current_right.stripe_checkout_session_id)
      is distinct from (excluded.status,excluded.stripe_checkout_session_id);
  delete from public.premium_checkouts where user_id=p_user and session_id=p_session;
  return result='active';
end $$;
revoke execute on function public.record_premium_purchase(uuid,text,text,timestamptz,text,boolean) from public,anon,authenticated;
grant execute on function public.record_premium_purchase(uuid,text,text,timestamptz,text,boolean) to service_role;
