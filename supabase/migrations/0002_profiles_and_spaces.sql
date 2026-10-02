-- Profiles get a username (for showing members and naming people in plans),
-- a timezone and a day-start hour (so a 12:30am tick lands on the evening
-- before). Spaces get a safe way to leave.

-- ------------------------------------------------------------ profiles

alter table public.profiles
  add column username       text unique,
  add column timezone       text not null default 'Asia/Kolkata',
  add column day_start_hour smallint not null default 4 check (day_start_hour between 0 and 12);

-- Usernames are the local part of the placeholder sign-in email (see src/lib/auth.ts).
update public.profiles p
  set username = split_part(u.email, '@', 1)
  from auth.users u
  where u.id = p.id and u.email like '%@users.habit-tracker.app';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    case when new.email like '%@users.habit-tracker.app' then split_part(new.email, '@', 1) end
  )
  on conflict do nothing;
  return new;
end $$;

-- The username is the sign-in name, so users may edit everything else but not that.
revoke update on public.profiles from authenticated;
grant update (display_name, timezone, day_start_hour) on public.profiles to authenticated;

-- ------------------------------------------------------------ spaces

-- Leaving never strands a space: if the last owner leaves, the longest-standing
-- member becomes owner; if nobody is left, the space is deleted.
create function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was_owner boolean;
  heir uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.group_members
    where group_id = p_group and user_id = auth.uid()
    returning role = 'owner' into was_owner;
  if not found then raise exception 'not a member'; end if;

  if was_owner and not exists (
    select 1 from public.group_members where group_id = p_group and role = 'owner'
  ) then
    select user_id into heir from public.group_members
      where group_id = p_group order by joined_at limit 1;
    if heir is null then
      delete from public.groups where id = p_group;
    else
      update public.group_members set role = 'owner'
        where group_id = p_group and user_id = heir;
    end if;
  end if;
end $$;

revoke execute on function public.leave_group(uuid) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;
