-- Habit tracker: foundation for auth + private groups.
--
-- Privacy model: a person sees a group, its members and whatever a later
-- migration scopes to that group only while they belong to it. Habits,
-- health logs and expenses are added in later migrations once their own
-- sharing rules (private vs. group-visible) are decided.

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) between 1 and 40),
  created_at   timestamptz not null default now()
);

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  invite_code text not null unique
              default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- ------------------------------------------------- profile on sign-up

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------ helpers
-- security definer so policies on group_members can call them without
-- recursing into group_members' own policy.

create function public.is_group_member(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = auth.uid()
  )
$$;

create function public.is_group_owner(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = auth.uid() and role = 'owner'
  )
$$;

create function public.shares_group_with(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members a
    join public.group_members b on b.group_id = a.group_id
    where a.user_id = auth.uid() and b.user_id = u
  )
$$;

-- ---------------------------------------------------------------- RLS

alter table public.profiles      enable row level security;
alter table public.groups        enable row level security;
alter table public.group_members enable row level security;

create policy "see self and group-mates" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_group_with(id));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- groups are created and joined only through the RPCs below
create policy "members see group" on public.groups for select to authenticated
  using (public.is_group_member(id));
create policy "owner renames group" on public.groups for update to authenticated
  using (public.is_group_owner(id)) with check (public.is_group_owner(id));
create policy "owner deletes group" on public.groups for delete to authenticated
  using (public.is_group_owner(id));

create policy "members see members" on public.group_members for select to authenticated
  using (public.is_group_member(group_id));
create policy "leave, or owner removes" on public.group_members for delete to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));

-- ---------------------------------------------------------------- RPCs

create function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.groups (name, created_by) values (btrim(p_name), auth.uid())
    returning id into g;
  insert into public.group_members (group_id, user_id, role) values (g, auth.uid(), 'owner');
  return g;
end $$;

-- What an invitee sees before joining: the group's name and size, nothing else.
create function public.preview_invite(p_code text)
returns table (group_id uuid, name text, member_count bigint)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, (select count(*) from public.group_members m where m.group_id = g.id)
  from public.groups g
  where g.invite_code = p_code
$$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into g from public.groups where invite_code = p_code;
  if g is null then raise exception 'invalid invite'; end if;
  insert into public.group_members (group_id, user_id) values (g, auth.uid())
    on conflict do nothing;
  return g;
end $$;

-- Owner can kill an invite link that leaked.
create function public.reset_invite(p_group uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not public.is_group_owner(p_group) then raise exception 'not the owner'; end if;
  update public.groups
    set invite_code = substr(md5(random()::text || clock_timestamp()::text), 1, 10)
    where id = p_group
    returning invite_code into c;
  return c;
end $$;

-- Functions are executable by PUBLIC by default; only signed-in users get these.
do $$
declare f text;
begin
  foreach f in array array[
    'public.create_group(text)',
    'public.preview_invite(text)',
    'public.join_group(text)',
    'public.reset_invite(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
