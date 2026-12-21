-- Security audit fixes, 2026-12-21.
--
-- Run this entire file once in the Supabase SQL Editor. It is forward-only and
-- idempotent. The transaction rolls back every statement if any statement fails.
-- Existing profile/download column grants that were verified as safe are kept.

begin;

-- Keep RLS enabled. profiles/downloads were already forced in the live project;
-- retain that protection when applying this file to an older schema.
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.downloads enable row level security;
alter table public.downloads force row level security;
alter table public.creator_packs enable row level security;
alter table public.partner_consents enable row level security;

-- ---------------------------------------------------------------------------
-- Creator packs: owners may edit and resubmit only as pending. Review is limited
-- to editors and the existing review accounts; permissive policies cannot be
-- used by an owner to self-approve or forge a review reason.
-- ---------------------------------------------------------------------------

create or replace function public.can_review_creator_packs()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select coalesce(public.is_editor(), false)
    or coalesce(auth.jwt() ->> 'email', '') = any (
      array['yamura@duck.com', 'theckie@protonmail.com', 'vovoplaygame3@gmail.com']
    );
$function$;

drop policy if exists "Creator packs are publicly readable if approved" on public.creator_packs;
drop policy if exists "Users can manage their own creator packs" on public.creator_packs;
drop policy if exists "Admins can review creator packs" on public.creator_packs;
drop policy if exists "creator_packs_admin_review" on public.creator_packs;
drop policy if exists "creator_packs_delete_policy" on public.creator_packs;
drop policy if exists "creator_packs_insert_policy" on public.creator_packs;
drop policy if exists "creator_packs_select_policy" on public.creator_packs;
drop policy if exists "creator_packs_update_policy" on public.creator_packs;

create policy "creator_packs_select_policy"
  on public.creator_packs for select to anon, authenticated
  using (
    status = 'approved'
    or auth.uid() = user_id
    or public.can_review_creator_packs()
  );

create policy "creator_packs_insert_policy"
  on public.creator_packs for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and review_reason is null
  );

create policy "creator_packs_update_policy"
  on public.creator_packs for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and review_reason is null
  );

create policy "creator_packs_admin_review"
  on public.creator_packs for update to authenticated
  using (public.can_review_creator_packs())
  with check (public.can_review_creator_packs());

create policy "creator_packs_delete_policy"
  on public.creator_packs for delete to authenticated
  using (auth.uid() = user_id);

revoke all on table public.creator_packs from public, anon, authenticated;
grant select on table public.creator_packs to anon, authenticated;
grant insert, update, delete on table public.creator_packs to authenticated;

-- New and changed rows must use absolute HTTP(S) links. NOT VALID deliberately
-- avoids rewriting or failing on legacy rows; the frontend also sanitizes them.
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.creator_packs'::regclass
      and conname = 'creator_packs_external_link_http'
  ) then
    alter table public.creator_packs
      add constraint creator_packs_external_link_http check (
        external_link is null or (
          external_link ~* '^https?://[^/[:space:]]+([/?#]|$)'
          and external_link !~* '^https?://[^/]*@'
        )
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.creator_packs'::regclass
      and conname = 'creator_packs_cover_image_url_http'
  ) then
    alter table public.creator_packs
      add constraint creator_packs_cover_image_url_http check (
        cover_image_url is null or (
          cover_image_url ~* '^https?://[^/[:space:]]+([/?#]|$)'
          and cover_image_url !~* '^https?://[^/]*@'
        )
      ) not valid;
  end if;
end;
$migration$;

-- ---------------------------------------------------------------------------
-- Downloads: clients may read counts and call only the controlled increment
-- RPC. All direct client writes, including legacy public policies, are removed.
-- ---------------------------------------------------------------------------

drop policy if exists "Anyone can view downloads" on public.downloads;
drop policy if exists "Anyone can insert downloads" on public.downloads;
drop policy if exists "Anyone can update downloads" on public.downloads;
drop policy if exists "Allow insert for anon" on public.downloads;
drop policy if exists "Allow select for anon" on public.downloads;
drop policy if exists "Allow update for anon" on public.downloads;
drop policy if exists "downloads_insert_authenticated" on public.downloads;
drop policy if exists "downloads_update_authenticated" on public.downloads;
drop policy if exists "downloads_select_authenticated" on public.downloads;

create policy "downloads_select_authenticated"
  on public.downloads for select to authenticated
  using (true);

revoke all on table public.downloads from public, anon, authenticated;
grant select on table public.downloads to authenticated;

-- ---------------------------------------------------------------------------
-- Profiles: remove table-wide grants so they cannot override column grants.
-- Re-grant only the exact public/owner columns verified in the live project.
-- Email, role, whitelist, timestamps and verification writes stay unavailable.
-- ---------------------------------------------------------------------------

drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
drop policy if exists "profiles_public_read" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_public_read"
  on public.profiles for select to anon, authenticated
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke all on table public.profiles from public, anon, authenticated;

grant select (avatar_url, bio, display_name, id, links, social_links, theme_config, username, verified)
  on table public.profiles to anon;
grant select (avatar_url, bio, display_name, id, links, social_links, theme_config, username, verified)
  on table public.profiles to authenticated;
grant insert (avatar_url, bio, display_name, id, links, social_links, username)
  on table public.profiles to authenticated;
grant update (avatar_url, bio, display_name, first_name, last_name, links, social_links, theme_config, username)
  on table public.profiles to authenticated;

-- Validate profile links when they are inserted or changed. Legacy rows are not
-- rewritten; invalid legacy values are rendered as non-links by the frontend.
create or replace function public.validate_profile_link_urls()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_item jsonb;
  v_key text;
  v_url text;
  v_check_links boolean := tg_op = 'INSERT';
  v_check_social boolean := tg_op = 'INSERT';
begin
  if tg_op = 'UPDATE' then
    v_check_links := new.links is distinct from old.links;
    v_check_social := new.social_links is distinct from old.social_links;
  end if;

  if v_check_links and new.links is not null then
    if jsonb_typeof(new.links) <> 'array' then
      raise exception 'profile links must be a JSON array' using errcode = '23514';
    end if;

    for v_item in
      select value from jsonb_array_elements(new.links)
    loop
      v_url := v_item ->> 'url';
      if coalesce(v_url, '') <> '' and (
        v_url !~* '^https?://[^/[:space:]]+([/?#]|$)'
        or v_url ~* '^https?://[^/]*@'
      ) then
        raise exception 'profile link URLs must be absolute HTTP(S) URLs without embedded credentials'
          using errcode = '23514';
      end if;
    end loop;
  end if;

  if v_check_social and new.social_links is not null then
    if jsonb_typeof(new.social_links) <> 'object' then
      raise exception 'profile social_links must be a JSON object' using errcode = '23514';
    end if;

    for v_key, v_url in
      select key, value from jsonb_each_text(new.social_links)
    loop
      if coalesce(v_url, '') <> '' and (
        v_url !~* '^https?://[^/[:space:]]+([/?#]|$)'
        or v_url ~* '^https?://[^/]*@'
      ) then
        raise exception 'profile social link URLs must be absolute HTTP(S) URLs without embedded credentials'
          using errcode = '23514';
      end if;
    end loop;
  end if;

  return new;
end;
$function$;

drop trigger if exists profiles_validate_link_urls on public.profiles;
create trigger profiles_validate_link_urls
  before insert or update on public.profiles
  for each row execute function public.validate_profile_link_urls();

-- ---------------------------------------------------------------------------
-- Partner program: consent snapshots and grants are service-role written only.
-- Users/partners revoke through one narrow RPC that changes revoked_at only.
-- App status, client mapping and permissions are no longer client-mutable.
-- ---------------------------------------------------------------------------

drop policy if exists "Users record their own consents" on public.partner_consents;
drop policy if exists "Users revoke their own consents" on public.partner_consents;
drop policy if exists "Partners revoke their app consents" on public.partner_consents;
drop policy if exists "Partners read their app consents" on public.partner_consents;
drop policy if exists "Users read their own consents" on public.partner_consents;

create policy "Partners read their app consents"
  on public.partner_consents for select to authenticated
  using (exists (
    select 1 from public.partner_apps a
    where a.id = partner_consents.app_id
      and public.is_partner_member(a.org_id)
  ));

create policy "Users read their own consents"
  on public.partner_consents for select to authenticated
  using (user_id = auth.uid());

create or replace function public.revoke_partner_consent(target_consent_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_consent public.partner_consents%rowtype;
  v_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select c.* into v_consent
  from public.partner_consents c
  where c.id = target_consent_id;

  if not found then
    return false;
  end if;

  select a.org_id into v_org_id
  from public.partner_apps a
  where a.id = v_consent.app_id;

  if v_consent.user_id is distinct from auth.uid()
    and not coalesce(public.is_partner_member(v_org_id), false) then
    raise exception 'not allowed to revoke this consent' using errcode = '42501';
  end if;

  update public.partner_consents c
  set revoked_at = coalesce(c.revoked_at, now())
  where c.id = target_consent_id;

  return true;
end;
$function$;

-- Used only after the owning user revokes their own grant, so the frontend can
-- also revoke Supabase's OAuth grant and refresh tokens. Other users get no row.
create or replace function public.get_my_consent_client_id(target_consent_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select a.supabase_client_id
  from public.partner_consents c
  join public.partner_apps a on a.id = c.app_id
  where c.id = target_consent_id
    and c.user_id = auth.uid()
  limit 1;
$function$;

-- Suspension immediately revokes our server-side grants. Reactivation does not
-- unrevoke them: the user must make a fresh, validated approval.
create or replace function public.revoke_consents_on_partner_suspension()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'suspended' and old.status is distinct from new.status then
    if tg_table_name = 'partner_apps' then
      update public.partner_consents c
      set revoked_at = now()
      where c.app_id = new.id and c.revoked_at is null;
    elsif tg_table_name = 'partner_orgs' then
      update public.partner_consents c
      set revoked_at = now()
      from public.partner_apps a
      where c.app_id = a.id
        and a.org_id = new.id
        and c.revoked_at is null;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists partner_apps_revoke_consents_on_suspension on public.partner_apps;
create trigger partner_apps_revoke_consents_on_suspension
  after update of status on public.partner_apps
  for each row execute function public.revoke_consents_on_partner_suspension();

drop trigger if exists partner_orgs_revoke_consents_on_suspension on public.partner_orgs;
create trigger partner_orgs_revoke_consents_on_suspension
  after update of status on public.partner_orgs
  for each row execute function public.revoke_consents_on_partner_suspension();

-- The public lookup must honor both app and organization status. Its return
-- type matches the current live function, so CREATE OR REPLACE is safe.
create or replace function public.partner_app_public(p_client_id text)
returns table (id uuid, name text, description text, logo_url text, permissions text[])
language sql
stable
security definer
set search_path = ''
as $function$
  select a.id, a.name, a.description, a.logo_url, a.permissions
  from public.partner_apps a
  join public.partner_orgs o on o.id = a.org_id
  where a.supabase_client_id = p_client_id
    and a.status = 'active'
    and o.status = 'active'
  limit 1;
$function$;

revoke all on table public.partner_consents from public, anon, authenticated;
grant select on table public.partner_consents to authenticated;

drop policy if exists "Anyone can request an invite" on public.partner_requests;

revoke all on table public.partner_orgs, public.partner_members, public.partner_apps,
  public.partner_api_keys, public.partner_requests, public.partner_usage_events
  from public, anon, authenticated;

grant select on table public.partner_orgs, public.partner_members, public.partner_apps,
  public.partner_api_keys, public.partner_usage_events to authenticated;
grant update (name, contact_email, updated_at) on table public.partner_orgs to authenticated;
grant update (name, description, logo_url, redirect_uris, onboarded_at, updated_at)
  on table public.partner_apps to authenticated;

-- Recreate partner read/update policies for authenticated roles only. Column
-- grants above limit updates to safe app/org fields; service_role retains full
-- administrative access for provisioning, suspension and permission changes.
drop policy if exists "Partner members read their org" on public.partner_orgs;
create policy "Partner members read their org"
  on public.partner_orgs for select to authenticated
  using (public.is_partner_member(id));

drop policy if exists "Partner owners update their org" on public.partner_orgs;
create policy "Partner owners update their org"
  on public.partner_orgs for update to authenticated
  using (exists (
    select 1 from public.partner_members m
    where m.org_id = partner_orgs.id and m.user_id = auth.uid() and m.role = 'owner'
  ))
  with check (exists (
    select 1 from public.partner_members m
    where m.org_id = partner_orgs.id and m.user_id = auth.uid() and m.role = 'owner'
  ));

drop policy if exists "Members read their own membership" on public.partner_members;
create policy "Members read their own membership"
  on public.partner_members for select to authenticated
  using (user_id = auth.uid() or public.is_partner_member(org_id));

drop policy if exists "Partner members read their app" on public.partner_apps;
create policy "Partner members read their app"
  on public.partner_apps for select to authenticated
  using (public.is_partner_member(org_id));

drop policy if exists "Partner members update their app" on public.partner_apps;
create policy "Partner members update their app"
  on public.partner_apps for update to authenticated
  using (public.is_partner_member(org_id))
  with check (public.is_partner_member(org_id));

drop policy if exists "Partner members read their keys" on public.partner_api_keys;
create policy "Partner members read their keys"
  on public.partner_api_keys for select to authenticated
  using (public.is_partner_member(org_id));

drop policy if exists "Partner members read their usage" on public.partner_usage_events;
create policy "Partner members read their usage"
  on public.partner_usage_events for select to authenticated
  using (org_id is not null and public.is_partner_member(org_id));

-- ---------------------------------------------------------------------------
-- Definer hardening and explicit EXECUTE ACLs. DO blocks make this safe when an
-- older schema does not contain every optional function. Trigger functions have
-- no direct client EXECUTE grant; their trigger invocation remains available.
-- ---------------------------------------------------------------------------

do $migration$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'can_review_creator_packs',
        'revoke_partner_consent',
        'get_my_consent_client_id',
        'revoke_consents_on_partner_suspension',
        'validate_profile_link_urls',
        'get_my_connected_apps',
        'get_my_profile',
        'get_public_profile',
        'increment_download_count',
        'is_editor',
        'is_partner_member',
        'partner_app_public',
        'analytics_track',
        'analytics_overview',
        'consume_looney_check_rate_limit',
        'release_looney_check_rate_limit',
        'set_updated_at',
        'update_updated_at_column',
        'handle_new_user'
      ])
  loop
    execute format('alter function %s set search_path = ''''', r.signature);
    execute format(
      'revoke all on function %s from public, anon, authenticated, service_role',
      r.signature
    );

    case r.proname
      when 'partner_app_public', 'get_public_profile', 'is_editor', 'can_review_creator_packs' then
        execute format(
          'grant execute on function %s to anon, authenticated, service_role',
          r.signature
        );
      when 'is_partner_member' then
        execute format(
          'grant execute on function %s to authenticated, service_role',
          r.signature
        );
      when 'get_my_connected_apps', 'get_my_profile', 'increment_download_count',
        'revoke_partner_consent', 'get_my_consent_client_id' then
        execute format(
          'grant execute on function %s to authenticated, service_role',
          r.signature
        );
      when 'analytics_track', 'analytics_overview',
        'consume_looney_check_rate_limit', 'release_looney_check_rate_limit' then
        execute format('grant execute on function %s to service_role', r.signature);
      else
        continue;
    end case;
  end loop;
end;
$migration$;

commit;
