-- Aggregate review only. Opening date cannot establish time since closure.
select
  (select count(*)::int from public.page_views where created_at < now() - interval '30 days') as old_visits,
  (select count(*)::int from public.family_invitations where expires_at < now() - interval '30 days') as old_invites,
  (select count(*)::int from public.bug_reports where status in ('resolved','closed')
      and created_at < now() - interval '90 days') as tickets_to_review;
