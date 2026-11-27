-- ProductRating database schema for Supabase.
-- Run this once in your Supabase project: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- It is safe to re-run: it drops and recreates the policies and functions it owns.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);

-- Products are shared by everyone, so a barcode scanned by you and your friends
-- resolves to the same product and the ratings can be pooled.
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  barcode text unique,
  name text not null check (char_length(name) between 1 and 120),
  brand text check (char_length(brand) <= 80),
  image_url text,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- One rating per user per product (editing replaces it).
create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  score smallint not null check (score between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists ratings_user_idx on public.ratings (user_id);

-- ---------------------------------------------------------------------------
-- Profile row for every new account
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(split_part(new.email, '@', 1), 40))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for accounts created before this script ran.
insert into public.profiles (id, display_name)
select id, left(split_part(email, '@', 1), 40) from auth.users
on conflict (id) do nothing;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ratings_touch on public.ratings;
create trigger ratings_touch before update on public.ratings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers used by the security policies
-- ---------------------------------------------------------------------------

-- True when the signed-in user is a member of group g.
create or replace function public.is_group_member(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = auth.uid()
  );
$$;

-- True when `other` is the signed-in user or shares at least one group with them.
create or replace function public.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or exists (
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = auth.uid() and theirs.user_id = other
  );
$$;

-- Photos are stored as "<owner user id>/<file>.jpg"; visible to the owner and their group mates.
create or replace function public.can_view_photo(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  owner_text text := split_part(object_name, '/', 1);
begin
  if owner_text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.shares_group(owner_text::uuid);
end;
$$;

-- ---------------------------------------------------------------------------
-- Group actions (security definer so users can join groups they can't see yet)
-- ---------------------------------------------------------------------------

create or replace function public.create_group(group_name text)
returns public.groups language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I
  positions constant int[] := array[0, 1, 2, 3, 4, 5, 10, 11]; -- fully random bytes of a v4 uuid
  bytes bytea;
  code text;
  g public.groups;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;
  loop
    bytes := uuid_send(gen_random_uuid());
    code := '';
    for i in 1 .. array_length(positions, 1) loop
      code := code || substr(alphabet, (get_byte(bytes, positions[i]) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.groups where invite_code = code);
  end loop;

  insert into public.groups (name, invite_code, created_by)
  values (trim(group_name), code, auth.uid())
  returning * into g;

  insert into public.group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end;
$$;

create or replace function public.join_group(code text)
returns public.groups language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;
  select * into g from public.groups
  where invite_code = upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g'));
  if g.id is null then
    raise exception 'No group found with that invite code';
  end if;
  insert into public.group_members (group_id, user_id) values (g.id, auth.uid())
  on conflict do nothing;
  return g;
end;
$$;

-- Owner can issue a new invite code (e.g. if the old one leaked).
create or replace function public.reset_invite_code(g uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  positions constant int[] := array[0, 1, 2, 3, 4, 5, 10, 11];
  bytes bytea;
  code text;
begin
  if not exists (select 1 from public.groups where id = g and created_by = auth.uid()) then
    raise exception 'Only the group owner can reset the invite code';
  end if;
  loop
    bytes := uuid_send(gen_random_uuid());
    code := '';
    for i in 1 .. array_length(positions, 1) loop
      code := code || substr(alphabet, (get_byte(bytes, positions[i]) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.groups where invite_code = code);
  end loop;
  update public.groups set invite_code = code where id = g;
  return code;
end;
$$;

revoke execute on function public.create_group(text) from anon, public;
revoke execute on function public.join_group(text) from anon, public;
revoke execute on function public.reset_invite_code(uuid) from anon, public;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.reset_invite_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Table access for signed-in users
-- (Newer Supabase projects don't expose new tables to the API automatically.
-- Row level security below still limits which rows each user can touch.)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, update, delete on public.groups to authenticated;
grant select, delete on public.group_members to authenticated;
grant select, insert, update on public.products to authenticated;
grant select, insert, update, delete on public.ratings to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.products enable row level security;
alter table public.ratings enable row level security;

drop policy if exists "profiles: self and group mates can read" on public.profiles;
create policy "profiles: self and group mates can read" on public.profiles
  for select to authenticated using (public.shares_group(id));
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "groups: members can read" on public.groups;
create policy "groups: members can read" on public.groups
  for select to authenticated using (public.is_group_member(id));
drop policy if exists "groups: owner can rename" on public.groups;
create policy "groups: owner can rename" on public.groups
  for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
drop policy if exists "groups: owner can delete" on public.groups;
create policy "groups: owner can delete" on public.groups
  for delete to authenticated using (created_by = (select auth.uid()));

drop policy if exists "members: members can read" on public.group_members;
create policy "members: members can read" on public.group_members
  for select to authenticated using (public.is_group_member(group_id));
drop policy if exists "members: leave or owner removes" on public.group_members;
create policy "members: leave or owner removes" on public.group_members
  for delete to authenticated using (
    user_id = (select auth.uid())
    or exists (select 1 from public.groups g where g.id = group_id and g.created_by = (select auth.uid()))
  );

drop policy if exists "products: signed-in users can read" on public.products;
create policy "products: signed-in users can read" on public.products
  for select to authenticated using (true);
drop policy if exists "products: signed-in users can add" on public.products;
create policy "products: signed-in users can add" on public.products
  for insert to authenticated with check (created_by = (select auth.uid()));
drop policy if exists "products: creator can edit" on public.products;
create policy "products: creator can edit" on public.products
  for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

drop policy if exists "ratings: self and group mates can read" on public.ratings;
create policy "ratings: self and group mates can read" on public.ratings
  for select to authenticated using (public.shares_group(user_id));
drop policy if exists "ratings: add own" on public.ratings;
create policy "ratings: add own" on public.ratings
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "ratings: edit own" on public.ratings;
create policy "ratings: edit own" on public.ratings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "ratings: delete own" on public.ratings;
create policy "ratings: delete own" on public.ratings
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Photo storage (private bucket, served through short-lived signed URLs)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos: upload to own folder" on storage.objects;
create policy "photos: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and split_part(name, '/', 1) = (select auth.uid())::text);

drop policy if exists "photos: delete own" on storage.objects;
create policy "photos: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and split_part(name, '/', 1) = (select auth.uid())::text);

drop policy if exists "photos: owner and group mates can view" on storage.objects;
create policy "photos: owner and group mates can view" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and public.can_view_photo(name));
