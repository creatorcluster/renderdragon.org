-- Read-only verification for 20261221000000_security_audit_fixes.sql.
-- Run this entire file after the migration. Read the expected result next to
-- each query; no diagnostic catalog columns from pg_policy are used here.

-- 1. Expected: all four rls_enabled = true; profiles/downloads rls_forced = true.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('creator_packs', 'downloads', 'partner_consents', 'profiles')
order by c.relname;

-- 2. Expected: no INSERT/UPDATE/DELETE policies on partner_consents/downloads.
-- creator_packs retains only the explicit owner/admin policies shown here.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('creator_packs', 'downloads', 'partner_consents', 'profiles')
order by tablename, policyname;

-- 3. Expected: zero rows. TRUNCATE bypasses RLS; TRIGGER/REFERENCES are not
-- needed by the PostgREST client and must not be granted to API roles.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and table_name in (
    'creator_packs', 'downloads', 'partner_consents', 'profiles',
    'partner_orgs', 'partner_members', 'partner_apps', 'partner_api_keys',
    'partner_requests', 'partner_usage_events'
  )
  and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')
order by table_name, grantee, privilege_type;

-- 4. Expected: zero rows. These tables have no direct client write grants.
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and (
    (table_name in ('partner_consents', 'downloads')
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
    or (table_name = 'profiles' and privilege_type in ('DELETE', 'TRUNCATE'))
    or (table_name = 'creator_packs' and grantee = 'anon'
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
    or (table_name in ('partner_orgs', 'partner_members', 'partner_api_keys',
      'partner_requests', 'partner_usage_events')
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
  )
order by table_name, grantee, privilege_type;

-- 5. Expected: partner_apps UPDATE grants only for the six safe columns below;
-- partner_orgs UPDATE grants only for name/contact_email/updated_at.
select table_name, grantee, column_name, privilege_type
from information_schema.role_column_grants
where table_schema = 'public'
  and table_name in ('partner_apps', 'partner_orgs')
  and grantee in ('anon', 'authenticated')
  and privilege_type = 'UPDATE'
order by table_name, column_name;

-- 6. Expected: zero rows. This checks sensitive profile columns specifically;
-- first_name/last_name UPDATE for the authenticated owner is intentionally allowed.
select table_name, grantee, column_name, privilege_type
from information_schema.role_column_grants
where table_schema = 'public'
  and table_name = 'profiles'
  and grantee in ('anon', 'authenticated')
  and (
    column_name in ('email', 'role', 'is_whitelisted', 'created_at', 'updated_at')
    or (column_name = 'verified' and privilege_type in ('INSERT', 'UPDATE'))
    or (column_name in ('first_name', 'last_name') and privilege_type in ('SELECT', 'INSERT'))
  )
order by grantee, column_name, privilege_type;

-- 7. Expected: every listed SECURITY DEFINER function has search_path="".
-- EXECUTE flags must match the migration: public lookup/profile/editor helpers
-- are anon+authenticated; member/own-consent/download RPCs are authenticated;
-- analytics/Looney rate-limit RPCs are service_role only.
select
  p.oid::regprocedure as function_name,
  p.prosecdef as security_definer,
  p.proconfig as settings,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'can_review_creator_packs', 'revoke_partner_consent',
    'get_my_consent_client_id', 'revoke_consents_on_partner_suspension',
    'get_my_connected_apps', 'get_my_profile', 'get_public_profile',
    'increment_download_count', 'is_editor', 'is_partner_member',
    'partner_app_public', 'analytics_track', 'analytics_overview',
    'consume_looney_check_rate_limit', 'release_looney_check_rate_limit'
  )
order by p.proname;

-- 8. Expected: zero rows for the functions covered by the migration. If an
-- unrelated definer function appears, pin its path separately after review.
select p.oid::regprocedure as function_name, p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and p.proname in (
    'can_review_creator_packs', 'revoke_partner_consent',
    'get_my_consent_client_id', 'revoke_consents_on_partner_suspension',
    'get_my_connected_apps', 'get_my_profile', 'get_public_profile',
    'increment_download_count', 'is_editor', 'is_partner_member',
    'partner_app_public', 'analytics_track', 'analytics_overview',
    'consume_looney_check_rate_limit', 'release_looney_check_rate_limit',
    'set_updated_at', 'update_updated_at_column', 'handle_new_user'
  )
  and not exists (
    select 1
    from unnest(coalesce(p.proconfig, array[]::text[])) as setting(value)
    where setting.value like 'search_path=%'
  )
order by p.proname;

-- 9. Expected: both constraints exist. convalidated = false is intentional:
-- legacy rows were not rewritten, while new/changed rows are checked.
select conname, conrelid::regclass as table_name, convalidated
from pg_constraint
where conrelid in ('public.creator_packs'::regclass, 'public.profiles'::regclass)
  and conname in (
    'creator_packs_external_link_http',
    'creator_packs_cover_image_url_http'
  )
order by conname;

-- 10. Expected: three enabled triggers (tgenabled = O): profile URL validation
-- and consent revocation on app/org suspension.
select tgname, tgrelid::regclass as table_name, tgenabled
from pg_trigger
where tgrelid in (
  'public.profiles'::regclass,
  'public.partner_apps'::regclass,
  'public.partner_orgs'::regclass
)
  and tgname in (
    'profiles_validate_link_urls',
    'partner_apps_revoke_consents_on_suspension',
    'partner_orgs_revoke_consents_on_suspension'
  )
  and not tgisinternal;

-- 11. Legacy-data review only; these SELECTs do not change data. Expected: review
-- any returned rows. The frontend blocks them and new/changed rows are rejected.
select id, external_link
from public.creator_packs
where external_link is not null
  and (
    external_link !~* '^https?://[^/[:space:]]+([/?#]|$)'
    or external_link ~* '^https?://[^/]*@'
  )
order by created_at desc
limit 50;

select id, cover_image_url
from public.creator_packs
where cover_image_url is not null
  and (
    cover_image_url !~* '^https?://[^/[:space:]]+([/?#]|$)'
    or cover_image_url ~* '^https?://[^/]*@'
  )
order by created_at desc
limit 50;

select p.id
from public.profiles p
where exists (
  select 1
  from jsonb_array_elements(
    case when jsonb_typeof(p.links) = 'array' then p.links else '[]'::jsonb end
  ) as item(value)
  where coalesce(item.value ->> 'url', '') <> ''
    and (
      item.value ->> 'url' !~* '^https?://[^/[:space:]]+([/?#]|$)'
      or item.value ->> 'url' ~* '^https?://[^/]*@'
    )
)
or exists (
  select 1
  from jsonb_each_text(
    case when jsonb_typeof(p.social_links) = 'object' then p.social_links else '{}'::jsonb end
  ) as social(key, value)
  where coalesce(social.value, '') <> ''
    and (
      social.value !~* '^https?://[^/[:space:]]+([/?#]|$)'
      or social.value ~* '^https?://[^/]*@'
    )
)
limit 50;
