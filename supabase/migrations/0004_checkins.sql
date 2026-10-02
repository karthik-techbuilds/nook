-- Daily check-ins: habit ticks, pauses, and per-day energy and sleep.
--
-- A missed day is never stored: a scheduled day with no log is a miss once it
-- has ended. Streaks are computed in the app (src/lib/streaks.ts).

create table public.habit_logs (
  id         uuid primary key default gen_random_uuid(),
  habit_id   uuid not null references public.habits (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  date       date not null,
  status     text not null check (status in ('done', 'scaled')),
  value      int check (value >= 0),         -- count habits: walks, litres …
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, user_id, date)
);
create index habit_logs_habit_date_idx on public.habit_logs (habit_id, date);

-- Travel, illness: paused days are skipped, not missed. habit_id null = all habits.
create table public.habit_pauses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  habit_id   uuid references public.habits (id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  reason     text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index habit_pauses_user_idx on public.habit_pauses (user_id);

create table public.day_logs (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  date        date not null,
  energy      smallint check (energy between 1 and 10),
  sleep_hours numeric(3, 1) check (sleep_hours between 0 and 24),
  note        text,
  updated_at  timestamptz not null default now(),
  primary key (user_id, date)
);

-- ------------------------------------------------------------ helpers

-- May this user tick this habit? Their own habit; a shared habit where anyone's
-- tick counts; or a shared habit they take part in.
create function public.can_log_habit(h uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.habits x
    where x.id = h
      and public.can_see_scope(x.user_id, x.group_id)
      and (
        x.user_id = auth.uid()
        or x.completion = 'any'
        or exists (select 1 from public.habit_participants p where p.habit_id = x.id and p.user_id = auth.uid())
      )
  )
$$;

-- ------------------------------------------------------------ RLS

alter table public.habit_logs enable row level security;
-- Seeing a habit means seeing its ticks: your own habits, and shared habits in your spaces.
create policy "see ticks on visible habits" on public.habit_logs for select to authenticated
  using (exists (
    select 1 from public.habits x where x.id = habit_id and public.can_see_scope(x.user_id, x.group_id)
  ));
create policy "tick as yourself" on public.habit_logs for insert to authenticated
  with check (user_id = auth.uid() and public.can_log_habit(habit_id));
create policy "change your own ticks" on public.habit_logs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_log_habit(habit_id));
create policy "remove your own ticks" on public.habit_logs for delete to authenticated
  using (user_id = auth.uid());

alter table public.habit_pauses enable row level security;
create policy "own pauses" on public.habit_pauses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.day_logs enable row level security;
create policy "own day logs" on public.day_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Joining or leaving a shared habit is always your own call; the existing
-- "members manage participants" policy already allows it.
