-- Savings goal deposits are done atomically in the database (no read-modify-write race).

create or replace function add_to_goal(p_goal uuid, p_amount bigint) returns void
language plpgsql security definer set search_path = public as $$
declare g savings_goals%rowtype;
begin
  select * into g from savings_goals where id = p_goal for update;
  if not found then raise exception 'Goal not found'; end if;
  if not is_member(g.business_id) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_amount is null or p_amount = 0 then raise exception 'Amount must not be zero'; end if;
  if g.saved_paise + p_amount < 0 then raise exception 'You cannot withdraw more than you have saved'; end if;
  update savings_goals
     set saved_paise = saved_paise + p_amount,
         is_completed = (saved_paise + p_amount >= target_paise)
   where id = p_goal;
end $$;

revoke all on function add_to_goal(uuid, bigint) from public, anon;
grant execute on function add_to_goal(uuid, bigint) to authenticated;
