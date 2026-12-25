-- Apply before deploying the matching families API. Membership SELECT already
-- limits family_members to auth.uid(), so this helper needs no elevated rights.
alter function public.is_family_member(uuid) security invoker;
revoke execute on function public.is_family_member(uuid) from public, anon;
grant execute on function public.is_family_member(uuid) to authenticated, service_role;

-- Keep raw tree, journey, invitation and book records behind the API.
-- Storage policies need caller-scoped SELECT on membership and messages.
revoke all on public.families, public.family_members, public.family_messages,
  public.family_invitations, public.family_trees, public.family_books, public.family_journeys
  from public, anon, authenticated;
grant select on public.family_members, public.family_messages to authenticated;
grant select, insert, update, delete on public.families, public.family_members, public.family_messages,
  public.family_invitations, public.family_trees, public.family_books, public.family_journeys to service_role;

alter policy "Family members can read family messages" on public.family_messages
using (
  public.is_family_member(family_id)
  and (author_id = (select auth.uid())
    or (unlock_year is null and message_type in ('standard','birth'))
    or unlock_year <= extract(year from now() at time zone 'UTC')::integer)
);

-- Aggregate queries are issued by the server. Trigger functions need no
-- direct client execution privileges.
revoke execute on function public.humanity_country_counts(), public.humanity_year_counts(),
  public.refresh_humanity_reaction_count(), public.refresh_humanity_report_count()
  from public, anon, authenticated;
grant execute on function public.humanity_country_counts(), public.humanity_year_counts()
  to service_role;

create or replace function public.accept_family_invitation(
  p_hash text, p_user uuid, p_verified_email text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  invitation public.family_invitations%rowtype;
begin
  select * into invitation from public.family_invitations
    where token_hash = p_hash for update;
  if not found or invitation.accepted_at is not null or invitation.expires_at <= clock_timestamp()
    or (invitation.invited_email is not null and lower(invitation.invited_email) is distinct from lower(p_verified_email))
    or (invitation.role = 'admin' and invitation.invited_email is null)
  then return null; end if;

  perform 1 from public.family_members
    where family_id = invitation.family_id and user_id = invitation.created_by
      and role in ('owner','admin') for share;
  if not found then return null; end if;

  insert into public.family_members(family_id,user_id,role)
    values (invitation.family_id,p_user,invitation.role)
    on conflict (family_id,user_id) do nothing;
  -- Following your own link should never consume it or change an existing role.
  if not found then return null; end if;
  update public.family_invitations set accepted_at = clock_timestamp(), accepted_by = p_user
    where id = invitation.id;
  return invitation.family_id;
end;
$$;
revoke all on function public.accept_family_invitation(text,uuid,text) from public, anon, authenticated;
grant execute on function public.accept_family_invitation(text,uuid,text) to service_role;
