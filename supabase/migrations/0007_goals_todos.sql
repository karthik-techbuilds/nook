-- Goals and to-dos, plus plan fields the app now acts on:
--   habits.day_notes   per-weekday line shown on Today ("Mon: upper push")
--   habits.from_week   the plan week a habit starts in (counted from plans.starts_on)
--   meal_slots.kcal / protein_g   summed per day against the plan's targets
--
-- Notes written in the app survive a re-import: apply_plan keeps a habit's or
-- goal's notes when the file leaves them out. "notes": "" clears them.

alter table public.habits
  add column day_notes jsonb not null default '{}',
  add column from_week int check (from_week >= 1);

alter table public.meal_slots
  add column kcal numeric check (kcal >= 0),
  add column protein_g numeric check (protein_g >= 0);

create table public.goals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete cascade,
  scope_id    uuid generated always as (coalesce(user_id, group_id)) stored,
  key         text not null,
  title       text not null,
  target_date date,
  habit_keys  text[] not null default '{}',   -- habits in the same scope that serve this goal
  notes       text,
  extra       jsonb not null default '{}',
  sort        int not null default 0,
  done_at     timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (scope_id, key),
  check (num_nonnulls(user_id, group_id) = 1)
);

create table public.todos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete cascade,
  group_id   uuid references public.groups (id) on delete cascade,
  scope_id   uuid generated always as (coalesce(user_id, group_id)) stored,
  title      text not null,
  notes      text,
  due_on     date,
  goal_key   text,                              -- a goal in the same scope
  extra      jsonb not null default '{}',
  created_by uuid references public.profiles (id) on delete set null,
  done_by    uuid references public.profiles (id) on delete set null,
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(user_id, group_id) = 1)
);
create index todos_scope_idx on public.todos (scope_id, done_at);

alter table public.goals enable row level security;
create policy "scope members read and write" on public.goals for all to authenticated
  using (public.can_see_scope(user_id, group_id))
  with check (public.can_see_scope(user_id, group_id));

alter table public.todos enable row level security;
create policy "scope members read and write" on public.todos for all to authenticated
  using (public.can_see_scope(user_id, group_id))
  with check (public.can_see_scope(user_id, group_id));

-- ------------------------------------------------------------ apply_plan
-- Same as 0003, plus: habit dayNotes and fromWeek, meal kcal and proteinG,
-- notes kept when left out, and two new sections:
--   goals   upsert by key (never removed by an import); "done" marks or reopens
--   todos   added unless an open to-do with the same title exists (never removed)

create or replace function public.apply_plan(p_group uuid, p_plan jsonb, p_raw jsonb, p_summary jsonb)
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
      (user_id, group_id, key, name, schedule, time_of_day, minimum, protected, completion, measure,
       day_notes, from_week, notes, extra, sort)
    select v_user, p_group, e->>'key', e->>'name', e->'schedule', (e->>'time')::time, e->>'minimum',
           coalesce((e->>'protected')::boolean, false), coalesce(e->>'completion', 'each'),
           coalesce(e->'measure', '{"type":"check"}'), coalesce(e->'dayNotes', '{}'), (e->>'fromWeek')::int,
           e->>'notes', coalesce(e->'extra', '{}'), (n - 1)::int
    from jsonb_array_elements(p_plan->'habits') with ordinality as t(e, n)
    on conflict (scope_id, key) do update set
      name = excluded.name, schedule = excluded.schedule, time_of_day = excluded.time_of_day,
      minimum = excluded.minimum, protected = excluded.protected, completion = excluded.completion,
      measure = excluded.measure, day_notes = excluded.day_notes, from_week = excluded.from_week,
      notes = coalesce(excluded.notes, h.notes), extra = excluded.extra, sort = excluded.sort,
      archived_at = null, updated_at = now();
    update public.habits set notes = null where scope_id = v_scope and notes = '';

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

  -- goals
  if p_plan ? 'goals' then
    insert into public.goals as g
      (user_id, group_id, key, title, target_date, habit_keys, notes, extra, sort, done_at, created_by)
    select v_user, p_group, e->>'key', e->>'title', (e->>'by')::date,
           coalesce(array(select jsonb_array_elements_text(e->'habits')), '{}'),
           e->>'notes', coalesce(e->'extra', '{}'), (n - 1)::int,
           case when (e->>'done')::boolean then now() end, auth.uid()
    from jsonb_array_elements(p_plan->'goals') with ordinality as t(e, n)
    on conflict (scope_id, key) do update set
      title = excluded.title, target_date = excluded.target_date, habit_keys = excluded.habit_keys,
      notes = coalesce(excluded.notes, g.notes), extra = excluded.extra, sort = excluded.sort,
      updated_at = now();
    update public.goals set notes = null where scope_id = v_scope and notes = '';
    -- "done" present: mark achieved (keeping the first date) or reopen. Absent: unchanged.
    update public.goals g set done_at = case when (e->>'done')::boolean then coalesce(g.done_at, now()) end
      from jsonb_array_elements(p_plan->'goals') e
      where g.scope_id = v_scope and g.key = e->>'key' and e ? 'done';
  end if;

  -- to-dos (added, never removed)
  if p_plan ? 'todos' then
    insert into public.todos (user_id, group_id, title, notes, due_on, goal_key, extra, created_by)
    select v_user, p_group, e->>'title', e->>'notes', (e->>'due')::date, e->>'goal', coalesce(e->'extra', '{}'), auth.uid()
    from jsonb_array_elements(p_plan->'todos') e
    where not exists (
      select 1 from public.todos t where t.scope_id = v_scope and t.done_at is null and t.title = e->>'title'
    );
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
    insert into public.meal_slots (user_id, group_id, weekday, slot, title, recipe_key, for_users, kcal, protein_g, notes, extra, sort)
    select v_user, p_group, d.key, e->>'slot', e->>'title', e->>'recipe',
           case when e ? 'forUserIds' then array(select jsonb_array_elements_text(e->'forUserIds'))::uuid[] end,
           (e->>'kcal')::numeric, (e->>'proteinG')::numeric,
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
