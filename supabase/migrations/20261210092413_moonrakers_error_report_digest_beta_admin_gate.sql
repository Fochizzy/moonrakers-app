-- Gate the owner crash digest on private.beta_admins instead of a hard-coded
-- address, so the app has one admin allowlist and no migration has to name
-- the admin.
--
-- Applied to production on 2026-12-10 with the owner's approval, using the
-- Supabase MCP apply_migration tool. This file is named for the version that
-- tool stamped on it.
--
-- Behaviour is unchanged for the current admin: private.beta_admins holds the
-- same login identity the old literal checked, stored lower-cased, and
-- private.is_beta_admin() compares it with lower(auth.jwt() ->> 'email') just
-- as the old check did. Everyone else still gets {"isOwner": false}, so the
-- client keeps hiding the card.
--
-- Do not name an admin by email in this or any later migration. Admins are
-- rows in private.beta_admins: add or remove one with an insert or delete run
-- by the owner, never with a literal in versioned SQL.
--
-- Only the gate changes. The rest of the body is copied verbatim from
-- 20260816110000_moonrakers_error_report_digest.sql (live as 20260816093648).
-- The last block also removes the default PUBLIC grant from the gate itself.

create or replace function public.get_error_report_digest()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not private.is_beta_admin() then
    -- Not an admin: report nothing rather than erroring, so the client can
    -- simply hide the card.
    return jsonb_build_object('isOwner', false);
  end if;

  with recent as (
    select *
    from public.client_error_reports
    where created_at > now() - interval '30 days'
  )
  select jsonb_build_object(
    'isOwner', true,
    'generatedAt', now(),
    'total30d', (select count(*) from recent),
    'fatal30d', (select count(*) from recent where is_fatal),
    'last7d', (select count(*) from recent where created_at > now() - interval '7 days'),
    'latest', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'message', left(r.message, 200),
        'platform', r.platform,
        'appVersion', r.app_version,
        'isFatal', r.is_fatal,
        'count', r.occurrences,
        'lastSeen', r.last_seen
      ) order by r.last_seen desc)
      from (
        select
          message,
          platform,
          app_version,
          is_fatal,
          count(*) as occurrences,
          max(created_at) as last_seen
        from recent
        group by message, platform, app_version, is_fatal
        order by max(created_at) desc
        limit 5
      ) r),
      '[]'::jsonb
    )
  )
  into result;

  return result;
end;
$$;

-- create or replace keeps the existing ACL; restated so this file alone
-- matches the surface set by moonrakers_lock_rpc_surface.
revoke all on function public.get_error_report_digest() from public, anon;
grant execute on function public.get_error_report_digest() to authenticated, service_role;

-- private.is_beta_admin() still holds Postgres's default EXECUTE grant to
-- PUBLIC. That is harmless while no API role has USAGE on schema private, but
-- moonrakers_beta_admins_rls already declined to rely on schema usage alone,
-- and neither does this. Every real caller keeps access:
--   * the admin RLS policies on beta_access_requests and bug_reports are all
--     `to authenticated`, and authenticated keeps its own grant below;
--   * public.is_beta_admin() and public.get_error_report_digest() are
--     security definer functions owned by postgres, the gate's owner.
revoke all on function private.is_beta_admin() from public, anon;
grant execute on function private.is_beta_admin() to authenticated;
