import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const repo = fileURLToPath(new URL('../', import.meta.url));
const fromRepo = (...parts) => path.join(repo, ...parts);
const migrationPath = fromRepo('supabase/migrations/20261221000000_security_audit_fixes.sql');
const verificationPath = fromRepo('supabase/verification/20261221000000_security_audit_fixes.sql');
const db = new PGlite();
await db.waitReady;

const execFile = async (path) => db.exec(fs.readFileSync(path, 'utf8'));
const reset = async () => {
  await db.exec('reset role;');
  await db.exec(`select set_config('request.jwt.claims', '', false);`);
};
const as = async (role, claims, sql) => {
  await reset();
  const json = JSON.stringify(claims).replaceAll("'", "''");
  await db.exec(`select set_config('request.jwt.claims', '${json}', false);`);
  await db.exec(`set role ${role};`);
  return db.query(sql);
};
const expectError = async (role, claims, sql, pattern = /permission denied|row-level security|row violates|authentication required|not allowed|HTTP\(S\)/i) => {
  try {
    await as(role, claims, sql);
  } catch (error) {
    const message = error?.message ?? String(error);
    assert.match(message, pattern, `Unexpected error: ${message}`);
    console.log(`EXPECTED DENIAL: ${message.split('\n')[0]}`);
    return;
  }
  throw new Error(`Expected statement to fail: ${sql}`);
};

const ids = {
  owner: '00000000-0000-4000-8000-000000000001',
  other: '00000000-0000-4000-8000-000000000002',
  editor: '00000000-0000-4000-8000-000000000003',
  partner: '00000000-0000-4000-8000-000000000004',
  admin: '00000000-0000-4000-8000-000000000005',
  org: '10000000-0000-4000-8000-000000000001',
  app: '10000000-0000-4000-8000-000000000002',
  consentOwner: '10000000-0000-4000-8000-000000000003',
  consentOther: '10000000-0000-4000-8000-000000000004',
  pack: '20000000-0000-4000-8000-000000000001',
  packAdmin: '20000000-0000-4000-8000-000000000002',
};
const auth = (id, email, role = 'authenticated') => ({ sub: id, email, role });

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;

  create function auth.jwt() returns jsonb
  language sql stable set search_path = '' as $f$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $f$;
  create function auth.uid() returns uuid
  language sql stable set search_path = '' as $f$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $f$;

  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb,
    created_at timestamptz default now(),
    email_confirmed_at timestamptz,
    is_anonymous boolean default false
  );

  create table public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text,
    first_name text,
    last_name text,
    display_name text,
    username text unique,
    avatar_url text,
    bio text,
    links jsonb default '[]'::jsonb,
    social_links jsonb default '{}'::jsonb,
    theme_config jsonb default '{}'::jsonb,
    verified boolean default false,
    role text default 'USER',
    is_whitelisted boolean default false,
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );
  create table public.creator_packs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    title text not null,
    slug text unique,
    small_description text,
    description text,
    cover_image_url text,
    external_link text,
    tags text[] default '{}',
    status text not null default 'pending',
    review_reason text,
    created_at timestamptz default now()
  );
  create table public.downloads (
    id bigint generated always as identity primary key,
    resource_id integer unique,
    count integer default 0
  );

  create function public.is_editor() returns boolean
  language sql stable security definer set search_path = public as $f$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'EDITOR')
  $f$;
  create function public.get_my_profile() returns public.profiles
  language sql stable security definer set search_path = public as $f$
    select p from public.profiles p where p.id = auth.uid() limit 1
  $f$;
  create function public.get_public_profile(user_id uuid)
  returns table(id uuid, display_name text, avatar_url text, username text)
  language plpgsql security definer set search_path = '' as $f$
  begin
    return query select p.id, p.display_name, p.avatar_url, p.username
    from public.profiles p where p.id = user_id;
  end; $f$;
  create function public.increment_download_count(target_resource_id integer)
  returns integer language plpgsql security definer set search_path = '' as $f$
  declare new_count integer;
  begin
    insert into public.downloads as d (resource_id, count) values (target_resource_id, 1)
    on conflict (resource_id) do update set count = d.count + 1
    returning d.count into new_count;
    return new_count;
  end; $f$;

  alter table public.profiles enable row level security;
  alter table public.creator_packs enable row level security;
  alter table public.downloads enable row level security;
  create policy "Public profiles are viewable by everyone" on public.profiles for select using (true);
  create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
  create policy "Users can manage their own creator packs" on public.creator_packs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  create policy "Anyone can view downloads" on public.downloads for select using (true);
  create policy "Anyone can insert downloads" on public.downloads for insert with check (true);
  create policy "Anyone can update downloads" on public.downloads for update using (true);
  grant all on table public.profiles to anon, authenticated;
  grant all on table public.creator_packs to anon, authenticated;
  grant all on table public.downloads to anon, authenticated;
`);

await execFile(fromRepo('supabase/migrations/20261015120000_partner_program.sql'));
await execFile(fromRepo('supabase/migrations/20261015120100_partner_app_public.sql'));
await execFile(fromRepo('supabase/migrations/20261015120200_partner_onboarding.sql'));
await execFile(fromRepo('supabase/migrations/20261015130000_my_connected_apps.sql'));
await execFile(fromRepo('supabase/migrations/20261015130100_partner_app_public_description.sql'));
await db.exec(`
  grant all on table public.partner_orgs, public.partner_members, public.partner_apps,
    public.partner_consents, public.partner_api_keys, public.partner_requests,
    public.partner_usage_events to anon, authenticated;
`);

await db.exec(`
  insert into auth.users (id, email) values
    ('${ids.owner}', 'owner@example.com'),
    ('${ids.other}', 'other@example.com'),
    ('${ids.editor}', 'editor@example.com'),
    ('${ids.partner}', 'partner@example.com'),
    ('${ids.admin}', 'yamura@duck.com');
  insert into public.profiles (id, email, display_name, username, role) values
    ('${ids.owner}', 'owner@example.com', 'Owner', 'owner', 'USER'),
    ('${ids.other}', 'other@example.com', 'Other', 'other', 'USER'),
    ('${ids.editor}', 'editor@example.com', 'Editor', 'editor', 'EDITOR'),
    ('${ids.partner}', 'partner@example.com', 'Partner', 'partner', 'USER'),
    ('${ids.admin}', 'yamura@duck.com', 'Admin', 'admin', 'USER');
`);

console.log('Applying security migration to mock live schema...');
await execFile(migrationPath);
console.log('MIGRATION EXECUTION OK');

console.log('Executing read-only verification script...');
await execFile(verificationPath);
console.log('VERIFICATION SCRIPT EXECUTION OK');

await db.exec(`
  insert into public.partner_orgs (id, name, status) values ('${ids.org}', 'Partner Org', 'active');
  insert into public.partner_members (org_id, user_id, role) values ('${ids.org}', '${ids.partner}', 'owner');
  insert into public.partner_apps (
    id, org_id, supabase_client_id, name, redirect_uris, permissions, status
  ) values (
    '${ids.app}', '${ids.org}', 'client-1', 'Partner App',
    array['https://partner.example/callback'], array['profile'], 'active'
  );
  insert into public.partner_consents (id, app_id, user_id, granted_permissions, email) values
    ('${ids.consentOwner}', '${ids.app}', '${ids.owner}', array['profile'], 'owner@example.com'),
    ('${ids.consentOther}', '${ids.app}', '${ids.other}', array['profile'], 'other@example.com');
  insert into public.creator_packs (id, user_id, title, slug, status, external_link)
  values ('${ids.packAdmin}', '${ids.other}', 'Admin review', 'admin-review', 'pending', 'https://example.com');
`);

// Partner consent writes are denied; the narrow revocation RPC still works.
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  insert into public.partner_consents (app_id, user_id, granted_permissions)
  values ('${ids.app}', '${ids.owner}', array['email'])
`);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.partner_consents set granted_permissions = array['email'] where id = '${ids.consentOwner}'
`);
let result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  select public.revoke_partner_consent('${ids.consentOwner}') as revoked
`);
assert.equal(result.rows[0].revoked, true);
await expectError('authenticated', auth(ids.other, 'other@example.com'), `
  select public.revoke_partner_consent('${ids.consentOwner}')
`, /not allowed/);
result = await as('authenticated', auth(ids.partner, 'partner@example.com'), `
  select public.revoke_partner_consent('${ids.consentOther}') as revoked
`);
assert.equal(result.rows[0].revoked, true);
result = await db.query(`select count(*)::int as count from public.partner_consents where revoked_at is not null`);
assert.equal(result.rows[0].count, 2);
console.log('PASS partner consent write lockdown and narrow revocation');

// Creator-pack owners cannot self-approve; editors and named reviewers can.
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  insert into public.creator_packs (id, user_id, title, slug, status, external_link)
  values ('${ids.pack}', '${ids.owner}', 'Owner pack', 'owner-pack', 'pending', 'https://example.com/pack')
  returning id
`);
assert.equal(result.rows[0].id, ids.pack);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  insert into public.creator_packs (user_id, title, status) values ('${ids.owner}', 'Self approve', 'approved')
`, /row-level security|row violates/);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.creator_packs set status = 'approved' where id = '${ids.pack}'
`, /row-level security|row violates/);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.creator_packs set review_reason = 'forged' where id = '${ids.pack}'
`, /row-level security|row violates/);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.creator_packs set external_link = 'javascript:alert(1)' where id = '${ids.pack}'
`, /check constraint|HTTP|violates/);
result = await as('authenticated', auth(ids.editor, 'editor@example.com'), `
  update public.creator_packs set status = 'approved' where id = '${ids.pack}' returning status
`);
assert.equal(result.rows[0].status, 'approved');
result = await as('authenticated', auth(ids.admin, 'yamura@duck.com'), `
  update public.creator_packs set status = 'approved' where id = '${ids.packAdmin}' returning status
`);
assert.equal(result.rows[0].status, 'approved');
console.log('PASS creator-pack moderation and URL constraints');

// Download counts are readable and incrementable only through the definer RPC.
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  insert into public.downloads (resource_id, count) values (1, 50)
`);
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `select public.increment_download_count(1) as count`);
assert.equal(result.rows[0].count, 1);
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `select public.increment_download_count(1) as count`);
assert.equal(result.rows[0].count, 2);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.downloads set count = 99 where resource_id = 1
`);
console.log('PASS download write lockdown and controlled increment');

// Profile table-wide grants cannot bypass column privileges or moderation fields.
await expectError('anon', { role: 'anon' }, `select email from public.profiles limit 1`);
result = await as('anon', { role: 'anon' }, `select display_name from public.profiles where id = '${ids.owner}'`);
assert.equal(result.rows[0].display_name, 'Owner');
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set role = 'EDITOR' where id = '${ids.owner}'
`);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set verified = true where id = '${ids.owner}'
`);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  select email from public.profiles where id = '${ids.owner}'
`);
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set display_name = 'Owner Updated' where id = '${ids.owner}' returning display_name
`);
assert.equal(result.rows[0].display_name, 'Owner Updated');
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  select email from public.get_my_profile()
`);
assert.equal(result.rows[0].email, 'owner@example.com');
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set links = '[{"url":"javascript:alert(1)"}]'::jsonb where id = '${ids.owner}'
`, /HTTP\(S\)/);
await expectError('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set social_links = '{"github":"data:text/html,bad"}'::jsonb where id = '${ids.owner}'
`, /HTTP\(S\)/);
result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  update public.profiles set
    links = '[{"url":"https://example.com/profile"}]'::jsonb,
    social_links = '{"github":"https://github.com/example"}'::jsonb
  where id = '${ids.owner}' returning id
`);
assert.equal(result.rows[0].id, ids.owner);
console.log('PASS profile column security, own-profile RPC, and URL trigger');

// Partner app administration cannot change client mapping, status or permissions.
result = await as('authenticated', auth(ids.partner, 'partner@example.com'), `
  update public.partner_apps set name = 'Renamed App' where id = '${ids.app}' returning name
`);
assert.equal(result.rows[0].name, 'Renamed App');
await expectError('authenticated', auth(ids.partner, 'partner@example.com'), `
  update public.partner_apps set status = 'suspended' where id = '${ids.app}'
`);
await expectError('authenticated', auth(ids.partner, 'partner@example.com'), `
  update public.partner_apps set permissions = array['email'] where id = '${ids.app}'
`);
await expectError('authenticated', auth(ids.partner, 'partner@example.com'), `
  update public.partner_apps set supabase_client_id = 'attacker-client' where id = '${ids.app}'
`);
result = await as('anon', { role: 'anon' }, `select name from public.partner_app_public('client-1')`);
assert.equal(result.rows[0].name, 'Renamed App');
await expectError('anon', { role: 'anon' }, `select * from public.partner_apps limit 1`);
console.log('PASS partner app field lockdown and public lookup');

result = await as('authenticated', auth(ids.owner, 'owner@example.com'), `
  select public.get_my_consent_client_id('${ids.consentOwner}') as client_id
`);
assert.equal(result.rows[0].client_id, 'client-1');
result = await as('authenticated', auth(ids.other, 'other@example.com'), `
  select public.get_my_consent_client_id('${ids.consentOwner}') as client_id
`);
assert.equal(result.rows[0].client_id, null);
console.log('PASS own-consent OAuth client lookup');

await reset();
await db.query(`update public.partner_consents set revoked_at = null`);
await db.query(`update public.partner_apps set status = 'suspended' where id = '${ids.app}'`);
result = await db.query(`select count(*)::int as count from public.partner_consents where revoked_at is not null`);
assert.equal(result.rows[0].count, 2);
result = await as('anon', { role: 'anon' }, `select name from public.partner_app_public('client-1')`);
assert.equal(result.rows.length, 0);
await reset();
await db.query(`update public.partner_apps set status = 'active' where id = '${ids.app}'`);
result = await db.query(`select count(*)::int as count from public.partner_consents where revoked_at is not null`);
assert.equal(result.rows[0].count, 2);

await db.query(`update public.partner_consents set revoked_at = null`);
await db.query(`update public.partner_orgs set status = 'suspended' where id = '${ids.org}'`);
result = await db.query(`select count(*)::int as count from public.partner_consents where revoked_at is not null`);
assert.equal(result.rows[0].count, 2);
result = await as('anon', { role: 'anon' }, `select name from public.partner_app_public('client-1')`);
assert.equal(result.rows.length, 0);
await reset();
await db.query(`update public.partner_orgs set status = 'active' where id = '${ids.org}'`);
result = await db.query(`select count(*)::int as count from public.partner_consents where revoked_at is not null`);
assert.equal(result.rows[0].count, 2);
console.log('PASS app/org suspension revokes grants and public lookup');

result = await db.query(`
  select
    has_function_privilege('anon', 'public.revoke_partner_consent(uuid)', 'EXECUTE') as anon_revoke,
    has_function_privilege('authenticated', 'public.revoke_partner_consent(uuid)', 'EXECUTE') as auth_revoke,
    has_function_privilege('anon', 'public.is_partner_member(uuid)', 'EXECUTE') as anon_member,
    has_function_privilege('authenticated', 'public.is_partner_member(uuid)', 'EXECUTE') as auth_member
`);
assert.deepEqual(result.rows[0], { anon_revoke: false, auth_revoke: true, anon_member: false, auth_member: true });
result = await db.query(`
  select count(*)::int as count from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.proname in (
    'revoke_partner_consent', 'get_my_consent_client_id', 'revoke_consents_on_partner_suspension',
    'get_my_connected_apps', 'get_my_profile',
    'get_public_profile', 'increment_download_count', 'is_editor',
    'is_partner_member', 'partner_app_public'
  ) and not exists (
    select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as s(value)
    where s.value like 'search_path=%'
  )
`);
assert.equal(result.rows[0].count, 0);
console.log('PASS function EXECUTE ACLs and search paths');

await reset();
console.log('Reapplying migration to check idempotency...');
await execFile(migrationPath);
await execFile(verificationPath);
console.log('IDEMPOTENCY AND VERIFICATION RERUN OK');

await db.close();
console.log('ALL SQL SECURITY TESTS PASSED');
