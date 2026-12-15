-- 025: each person's own theme (light, dark or follow the device).
--
-- Additive: one nullable column and one function. Nothing is changed or removed.
-- The setting belongs to the person: it is NOT a company setting. The only way to
-- write it is the function below, which writes the CALLER's row and nobody else's
-- (the table still has no direct update grant for anyone).

alter table public.ee_staff
  add column if not exists theme text check (theme is null or theme in ('light', 'dark', 'system'));

create or replace function public.ee_set_my_theme(p_theme text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is null then raise exception 'You are not on the team.'; end if;
  if p_theme is null or p_theme not in ('light', 'dark', 'system') then
    raise exception 'Choose light, dark or system.';
  end if;
  update public.ee_staff set theme = p_theme where user_id = auth.uid();
end;
$$;

revoke all on function public.ee_set_my_theme(text) from public, anon;
grant execute on function public.ee_set_my_theme(text) to authenticated;
