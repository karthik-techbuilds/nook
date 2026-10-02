-- Plans: habits, a weekly meal plan, recipes, prep, groceries and guide pages,
-- imported from a daybook.plan/v1 file (docs/plan-format.md).
--
-- Everything belongs to one scope: a person (user_id) or a space (group_id).
-- Personal rows are visible only to their owner; space rows to every member,
-- and any member may change them (the household trusts each other).

-- ------------------------------------------------------------ helpers

create function public.can_see_scope(u uuid, g uuid) returns boolean
language sql stable set search_path = '' as $$
  select (u is not null and u = auth.uid()) or (g is not null and public.is_group_member(g))
$$;

-- ------------------------------------------------------------ tables
-- scope_id = whichever of user_id / group_id is set, so "unique per scope" is one index.

create table public.plan_imports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete cascade,
  scope_id    uuid generated always as (coalesce(user_id, group_id)) stored,
  imported_by uuid references public.profiles (id) on delete set null,
  name        text not null,
  raw         jsonb not null,
  summary     jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  check (num_nonnulls(user_id, group_id) = 1)
);
create index plan_imports_scope_idx on public.plan_imports (scope_id, created_at desc);

-- One row per scope: the plan's name, start date, targets and phases.
create table public.plans (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored unique,
  name       text not null,
  starts_on  date,
  targets    jsonb not null default '{}',
  phases     jsonb not null default '[]',
  meal_slots text[] not null default '{breakfast,lunch,snack,dinner}',
  notes      text,
  extra      jsonb not null default '{}',
  import_id  uuid references public.plan_imports (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (num_nonnulls(user_id, group_id) = 1)
);

create table public.habits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references public.profiles (id) on delete cascade,
  group_id     uuid references public.groups (id) on delete cascade,
  scope_id     uuid generated always as (coalesce(user_id, group_id)) stored,
  key          text not null,
  name         text not null,
  schedule     jsonb not null default '"daily"',
  time_of_day  time,
  minimum      text,
  protected    boolean not null default false,
  completion   text not null default 'each' check (completion in ('each', 'any')),
  measure      jsonb not null default '{"type":"check"}',
  notes        text,
  extra        jsonb not null default '{}',
  sort         int not null default 0,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (scope_id, key),
  check (num_nonnulls(user_id, group_id) = 1)
);

-- Who tracks a shared habit. Opt-in, so non-participants never show as missing.
create table public.habit_participants (
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  primary key (habit_id, user_id)
);

create table public.recipes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete cascade,
  scope_id    uuid generated always as (coalesce(user_id, group_id)) stored,
  key         text not null,
  title       text not null,
  servings    int,
  minutes     int,
  ingredients text[] not null default '{}',
  steps       text,
  tags        text[] not null default '{}',
  notes       text,
  extra       jsonb not null default '{}',
  updated_at  timestamptz not null default now(),
  unique (scope_id, key),
  check (num_nonnulls(user_id, group_id) = 1)
);

create table public.meal_slots (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored,
  weekday    text not null check (weekday in ('mon','tue','wed','thu','fri','sat','sun')),
  slot       text not null,
  title      text not null,
  recipe_key text,
  for_users  uuid[],              -- null = everyone in the scope
  notes      text,
  extra      jsonb not null default '{}',
  sort       int not null default 0,
  check (num_nonnulls(user_id, group_id) = 1)
);
create index meal_slots_scope_idx on public.meal_slots (scope_id, weekday);

create table public.prep_tasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored,
  title      text not null,
  minutes    int,
  day        text check (day in ('mon','tue','wed','thu','fri','sat','sun')),
  notes      text,
  extra      jsonb not null default '{}',
  sort       int not null default 0,
  done_by    uuid references public.profiles (id) on delete set null,
  done_at    timestamptz,
  check (num_nonnulls(user_id, group_id) = 1)
);
create index prep_tasks_scope_idx on public.prep_tasks (scope_id);

create table public.grocery_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored,
  name       text not null,
  qty        text,
  category   text,
  notes      text,
  extra      jsonb not null default '{}',
  sort       int not null default 0,
  checked_by uuid references public.profiles (id) on delete set null,
  checked_at timestamptz,
  check (num_nonnulls(user_id, group_id) = 1)
);
create index grocery_items_scope_idx on public.grocery_items (scope_id);

create table public.guide_pages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored,
  title      text not null,
  body       text not null,
  sort       int not null default 0,
  updated_at timestamptz not null default now(),
  unique (scope_id, title),
  check (num_nonnulls(user_id, group_id) = 1)
);

-- ------------------------------------------------------------ RLS

do $$
declare t text;
begin
  foreach t in array array['plans','habits','recipes','meal_slots','prep_tasks','grocery_items','guide_pages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "scope members read and write" on public.%I for all to authenticated
         using (public.can_see_scope(user_id, group_id))
         with check (public.can_see_scope(user_id, group_id))', t);
  end loop;
end $$;

-- Import history is append-only.
alter table public.plan_imports enable row level security;
create policy "scope members read" on public.plan_imports for select to authenticated
  using (public.can_see_scope(user_id, group_id));
create policy "import as yourself" on public.plan_imports for insert to authenticated
  with check (imported_by = auth.uid() and public.can_see_scope(user_id, group_id));

-- Members see a shared habit's participants and may set them to any member.
alter table public.habit_participants enable row level security;
create policy "see participants" on public.habit_participants for select to authenticated
  using (exists (
    select 1 from public.habits h
    where h.id = habit_id and public.can_see_scope(h.user_id, h.group_id)
  ));
create policy "members manage participants" on public.habit_participants for all to authenticated
  using (exists (
    select 1 from public.habits h
    where h.id = habit_id and h.group_id is not null and public.is_group_member(h.group_id)
  ))
  with check (exists (
    select 1 from public.habits h
    join public.group_members m on m.group_id = h.group_id and m.user_id = habit_participants.user_id
    where h.id = habit_id and public.is_group_member(h.group_id)
  ));

-- Housemates see grocery and prep ticks live.
alter publication supabase_realtime add table public.grocery_items, public.prep_tasks;

-- ------------------------------------------------------------ apply_plan
-- Applies one checked plan file in a single transaction. p_plan is the
-- normalized form from src/lib/plan (camelCase, usernames already resolved
-- to ids). Runs as the caller, so RLS decides what they may write.
--
-- Sections absent from the file are left alone. Present sections:
--   habits     upsert by key; habits missing from the file are archived
--   recipes    upsert by key (never removed by an import)
--   guide      upsert by title (never removed by an import)
--   meals, prep, groceries   replaced as a whole

create function public.apply_plan(p_group uuid, p_plan jsonb, p_raw jsonb, p_summary jsonb)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_user   uuid := case when p_group is null then auth.uid() end;
  v_scope  uuid := coalesce(p_group, auth.uid());
  v_import uuid;
  x        jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_group is not null and not public.is_group_member(p_group) then
    raise exception 'not a member of that space';
  end if;

  insert into public.plan_imports (user_id, group_id, imported_by, name, raw, summary)
    values (v_user, p_group, auth.uid(), p_plan->>'name', p_raw, coalesce(p_summary, '{}'))
    returning id into v_import;

  insert into public.plans as p (user_id, group_id, name, starts_on, targets, phases, meal_slots, notes, extra, import_id)
  values (
    v_user, p_group, p_plan->>'name',
    (p_plan->>'startsOn')::date,
    coalesce(p_plan->'targets', '{}'),
    coalesce(p_plan->'phases', '[]'),
    case when p_plan->'meals' ? 'slots'
      then array(select jsonb_array_elements_text(p_plan->'meals'->'slots'))
      else '{breakfast,lunch,snack,dinner}' end,
    p_plan->>'notes',
    coalesce(p_plan->'extra', '{}'),
    v_import
  )
  on conflict (scope_id) do update set
    name       = excluded.name,
    starts_on  = case when p_plan ? 'startsOn' then excluded.starts_on else p.starts_on end,
    targets    = case when p_plan ? 'targets'  then excluded.targets   else p.targets end,
    phases     = case when p_plan ? 'phases'   then excluded.phases    else p.phases end,
    meal_slots = case when p_plan->'meals' ? 'slots' then excluded.meal_slots else p.meal_slots end,
    notes      = case when p_plan ? 'notes'    then excluded.notes     else p.notes end,
    extra      = excluded.extra,
    import_id  = v_import,
    updated_at = now();

  -- habits
  if p_plan ? 'habits' then
    insert into public.habits as h
      (user_id, group_id, key, name, schedule, time_of_day, minimum, protected, completion, measure, notes, extra, sort)
    select v_user, p_group, e->>'key', e->>'name', e->'schedule', (e->>'time')::time, e->>'minimum',
           coalesce((e->>'protected')::boolean, false), coalesce(e->>'completion', 'each'),
           coalesce(e->'measure', '{"type":"check"}'), e->>'notes', coalesce(e->'extra', '{}'), (n - 1)::int
    from jsonb_array_elements(p_plan->'habits') with ordinality as t(e, n)
    on conflict (scope_id, key) do update set
      name = excluded.name, schedule = excluded.schedule, time_of_day = excluded.time_of_day,
      minimum = excluded.minimum, protected = excluded.protected, completion = excluded.completion,
      measure = excluded.measure, notes = excluded.notes, extra = excluded.extra, sort = excluded.sort,
      archived_at = null, updated_at = now();

    update public.habits set archived_at = now(), updated_at = now()
      where scope_id = v_scope and archived_at is null
        and key not in (select e->>'key' from jsonb_array_elements(p_plan->'habits') e);

    if p_group is not null then
      -- Explicit participant lists replace the current ones.
      for x in select e from jsonb_array_elements(p_plan->'habits') e where e ? 'participantIds' loop
        delete from public.habit_participants
          where habit_id = (select id from public.habits where scope_id = v_scope and key = x->>'key');
        insert into public.habit_participants (habit_id, user_id)
          select h.id, u::uuid
          from public.habits h, jsonb_array_elements_text(x->'participantIds') u
          where h.scope_id = v_scope and h.key = x->>'key';
      end loop;
      -- A shared habit nobody tracks yet starts with the importer.
      insert into public.habit_participants (habit_id, user_id)
        select h.id, auth.uid() from public.habits h
        where h.scope_id = v_scope and h.archived_at is null
          and not exists (select 1 from public.habit_participants hp where hp.habit_id = h.id)
        on conflict do nothing;
    end if;
  end if;

  -- recipes
  if p_plan ? 'recipes' then
    insert into public.recipes as r
      (user_id, group_id, key, title, servings, minutes, ingredients, steps, tags, notes, extra)
    select v_user, p_group, e->>'key', e->>'title', (e->>'servings')::int, (e->>'minutes')::int,
           coalesce(array(select jsonb_array_elements_text(e->'ingredients')), '{}'),
           e->>'steps',
           coalesce(array(select jsonb_array_elements_text(e->'tags')), '{}'),
           e->>'notes', coalesce(e->'extra', '{}')
    from jsonb_array_elements(p_plan->'recipes') e
    on conflict (scope_id, key) do update set
      title = excluded.title, servings = excluded.servings, minutes = excluded.minutes,
      ingredients = excluded.ingredients, steps = excluded.steps, tags = excluded.tags,
      notes = excluded.notes, extra = excluded.extra, updated_at = now();
  end if;

  -- guide pages
  if p_plan ? 'guide' then
    insert into public.guide_pages as g (user_id, group_id, title, body, sort)
    select v_user, p_group, e->>'title', e->>'body', (n - 1)::int
    from jsonb_array_elements(p_plan->'guide') with ordinality as t(e, n)
    on conflict (scope_id, title) do update set body = excluded.body, sort = excluded.sort, updated_at = now();
  end if;

  -- meals (replaced)
  if p_plan ? 'meals' then
    delete from public.meal_slots where scope_id = v_scope;
    insert into public.meal_slots (user_id, group_id, weekday, slot, title, recipe_key, for_users, notes, extra, sort)
    select v_user, p_group, d.key, e->>'slot', e->>'title', e->>'recipe',
           case when e ? 'forUserIds' then array(select jsonb_array_elements_text(e->'forUserIds'))::uuid[] end,
           e->>'notes', coalesce(e->'extra', '{}'), (n - 1)::int
    from jsonb_each(p_plan->'meals'->'days') d,
         jsonb_array_elements(d.value) with ordinality as t(e, n);
  end if;

  -- prep (replaced)
  if p_plan ? 'prep' then
    delete from public.prep_tasks where scope_id = v_scope;
    insert into public.prep_tasks (user_id, group_id, title, minutes, day, notes, extra, sort)
    select v_user, p_group, e->>'title', (e->>'minutes')::int, e->>'day', e->>'notes',
           coalesce(e->'extra', '{}'), (n - 1)::int
    from jsonb_array_elements(p_plan->'prep') with ordinality as t(e, n);
  end if;

  -- groceries (replaced)
  if p_plan ? 'groceries' then
    delete from public.grocery_items where scope_id = v_scope;
    insert into public.grocery_items (user_id, group_id, name, qty, category, notes, extra, sort)
    select v_user, p_group, e->>'name', e->>'qty', e->>'category', e->>'notes',
           coalesce(e->'extra', '{}'), (n - 1)::int
    from jsonb_array_elements(p_plan->'groceries') with ordinality as t(e, n);
  end if;

  return v_import;
end $$;

revoke execute on function public.apply_plan(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.apply_plan(uuid, jsonb, jsonb, jsonb) to authenticated;
