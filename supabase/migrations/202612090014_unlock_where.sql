-- Supabase refuses UPDATE without WHERE (safeupdate); the lock is one row, so say which.
create or replace function public.unlock_device(p_pin text, p_answer text, p_label text) returns text
language plpgsql security definer set search_path = ''
as $$
declare l public.office_lock;
begin
  if not public.is_owner() then raise exception 'not_owner' using errcode = '42501'; end if;
  select * into l from public.office_lock where id for update;
  if not found then return public.new_device(p_label); end if;
  if l.locked_until > now() then raise exception 'locked_until %', l.locked_until; end if;
  if l.pin_hash = extensions.crypt(coalesce(p_pin, ''), l.pin_hash) and l.answer_hash = extensions.crypt(public.norm_answer(p_answer), l.answer_hash) then
    update public.office_lock set failed = 0, locked_until = null where id;
    return public.new_device(p_label);
  end if;
  update public.office_lock set failed = l.failed + 1,
    locked_until = case when l.failed + 1 >= 5 then now() + make_interval(mins => 15 * (l.failed + 1 - 4)) else null end
  where id;
  return null;
end $$;
