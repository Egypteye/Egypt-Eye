-- Rules test for migration 009 (lead owners). Rolled back by an intentional error;
-- the error text is the report. Expected: "OWNERS: 2:N 3:0 7:N 8:0  ok refused:... ok self-assign"
-- where N is the number of admin/reservations staff (the same for Reservations and the Inspector),
-- and Operations (3) and the Photo Editor (8) see no owners at all.
do $do$
declare r text := ''; n int;
begin
  insert into auth.users (id,email) values ('00000000-0000-4000-8000-0000000000a2','o-res@example.invalid'),('00000000-0000-4000-8000-0000000000a3','o-ops@example.invalid'),('00000000-0000-4000-8000-0000000000a7','o-insp@example.invalid'),('00000000-0000-4000-8000-0000000000a8','o-ph@example.invalid');
  insert into public.ee_staff (user_id,email,role,active) values ('00000000-0000-4000-8000-0000000000a2','o-res@example.invalid','reservations',true),('00000000-0000-4000-8000-0000000000a3','o-ops@example.invalid','operations',true),('00000000-0000-4000-8000-0000000000a7','o-insp@example.invalid','inspector',true),('00000000-0000-4000-8000-0000000000a8','o-ph@example.invalid','photo_editor',true);
  insert into public.ee_leads (name, created_by) values ('O lead','00000000-0000-4000-8000-0000000000a2');
  foreach n in array array[2,3,7,8] loop
    perform set_config('request.jwt.claims', json_build_object('sub', format('00000000-0000-4000-8000-0000000000a%s', n), 'role','authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', format('00000000-0000-4000-8000-0000000000a%s', n), true);
    set local role authenticated;
    r := r || n || ':' || (select count(*) from public.ee_lead_owners()) || ' ';
    reset role;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-4000-8000-0000000000a2','role','authenticated')::text, true);
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a2', true);
  set local role authenticated;
  begin
    update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a3' where name='O lead';
    r := r || ' BAD assign ops allowed';
  exception when others then r := r || ' ok refused:' || left(sqlerrm,50);
  end;
  update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a2' where name='O lead';
  r := r || ' ok self-assign';
  reset role;
  raise exception 'OWNERS: %', r;
end $do$;
