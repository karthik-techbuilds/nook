-- "Delete my account" (Settings). Leaves every space first, the same way the
-- Leave button does: ownership passes to the longest-standing member and a
-- space left empty is deleted. Then the sign-in is deleted, which cascades to
-- the profile and everything personal: private plans, your ticks (also on
-- shared habits), pauses, energy and sleep. Shared plans stay with the space;
-- "done by" and "imported by" on them become blank.

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  g  uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  for g in select group_id from public.group_members where user_id = me loop
    perform public.leave_group(g);
  end loop;
  delete from auth.users where id = me;
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
