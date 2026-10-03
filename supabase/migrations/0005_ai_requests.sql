-- One row per in-app plan generation, so each person gets a daily cap and the
-- shared Gemini free quota can't be used up by one account (docs/PLAN.md §6).
-- Only counts and token numbers are kept, never the request or the plan.

create table public.ai_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  model         text not null,
  ok            boolean,                 -- null while running
  input_tokens  int,
  output_tokens int,
  created_at    timestamptz not null default now()
);
create index ai_requests_user_idx on public.ai_requests (user_id, created_at desc);

-- Users add and update their own rows and see them. No delete, so the cap
-- can't be reset by removing rows.
alter table public.ai_requests enable row level security;
create policy "own requests" on public.ai_requests for select to authenticated
  using (user_id = auth.uid());
create policy "log own requests" on public.ai_requests for insert to authenticated
  with check (user_id = auth.uid());
create policy "finish own requests" on public.ai_requests for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
