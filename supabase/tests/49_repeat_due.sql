begin;
-- รายการถึงรอบซื้อซ้ำ (20261222170000): สิทธิ์ + ขอบเขต + กติการอบ (ข้อมูลจริง อ่านอย่างเดียว). Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; res jsonb; v_ok boolean; v_n int; v_bad int; r jsonb; v_prev int := -1000; v_owner uuid;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true);
  assert (select count(*) from dsales.dsales_settings where key in ('repeat_min_times', 'repeat_lead_days', 'repeat_overdue_max_days')) = 3, 'settings';
  assert not has_function_privilege('authenticated', 'dsales.dsales_repeat_cycles()', 'execute'), 'cycles is internal';
  assert not has_function_privilege('anon', 'dsales.dsales_repeat_due(text, text, uuid, integer, integer)', 'execute'), 'anon cannot call';
  -- กติกา: ≥ 3 วันซื้อ, รอบ 7–180, อยู่ในช่วง -60..7, 1 แถวต่อเบอร์
  select count(*) filter (where c.times < 3 or c.cycle_days not between 7 and 180 or c.due_in not between -60 and 7
                             or c.due_in <> (c.last_date + c.cycle_days) - (now() at time zone 'Asia/Bangkok')::date or c.product is null),
         count(*) - count(distinct c.phone)
    into v_bad, v_n from dsales.dsales_repeat_cycles() c;
  assert v_bad = 0, format('%s cycle rows break the rules', v_bad);
  assert v_n = 0, 'one row per phone';
  -- ไม่นับรายการที่ไม่ใช่สินค้า (20261222180000)
  assert not exists (select 1 from dsales.dsales_repeat_cycles() c where lower(c.sku) in ('bebecare', 'dummy', 'invoice')
                        or lower(c.product) like '%warranty%' or c.product like '%ใบแจ้งหนี้%'), 'no warranty / invoice / dummy rows';
  -- ตรวจรอบของ 1 เบอร์กับการคำนวณตรง ๆ
  assert not exists (
    select 1 from (select * from dsales.dsales_repeat_cycles() limit 5) c
    where c.times <> (select count(distinct l.txn_date) from public.lendi_purchase_lines l where l.phone = c.phone and l.sku = c.sku)
       or c.last_date <> (select max(l.txn_date) from public.lendi_purchase_lines l where l.phone = c.phone and l.sku = c.sku)), 'times / last match raw lines';

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  res := dsales.dsales_repeat_due('mine');
  assert (res -> 'counts' ->> 'total')::int = 0 and res -> 'rows' = '[]'::jsonb, 'new rep owns nobody';
  assert (dsales.dsales_repeat_due('team') -> 'counts' ->> 'total')::int = 0, 'team scope is admin only';
  v_ok := false;
  begin perform dsales.dsales_repeat_due('mine', null, v_admin); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot view as another user';

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  res := dsales.dsales_repeat_due('team');
  v_n := (res -> 'counts' ->> 'total')::int;
  assert v_n = (res -> 'counts' ->> 'over')::int + (res -> 'counts' ->> 'today')::int + (res -> 'counts' ->> 'soon')::int, 'counts add up';
  assert jsonb_array_length(res -> 'rows') = least(v_n, 100), 'rows up to the limit';
  for r in select * from jsonb_array_elements(res -> 'rows') loop
    assert (r -> 'repeat' ->> 'dueIn')::int >= v_prev, 'ordered by most overdue first';
    v_prev := (r -> 'repeat' ->> 'dueIn')::int;
    assert (r -> 'repeat' ->> 'times')::int >= 3 and r ->> 'phone' is not null and r -> 'chat_rooms' is not null and not (r ->> 'no_call')::boolean, 'row shape';
  end loop;
  assert jsonb_array_length(dsales.dsales_repeat_due('team', null, null, 0) -> 'rows') = 0, 'limit 0 = counts only';
  assert (dsales.dsales_repeat_due('team', null, null, 0) -> 'counts' ->> 'total')::int = v_n, 'counts do not depend on the page';
  assert (dsales.dsales_repeat_due('team', 'bebeplay') -> 'counts' ->> 'total')::int + (dsales.dsales_repeat_due('team', 'hosttail') -> 'counts' ->> 'total')::int >= 0, 'brand filter runs';
  assert (dsales.dsales_repeat_due('nope') -> 'counts' ->> 'total')::int = 0, 'unknown scope = nothing';
  -- หัวหน้าดูในมุมมองเซลล์: ทุกแถวเป็นของเซลล์คนนั้น
  reset role;
  select coalesce(l.owner_id, b.owner_id) into v_owner
  from dsales.dsales_repeat_cycles() c join dsales.dsales_customer_base b on b.phone_normalized = c.phone
  left join dsales.dsales_leads l on l.phone_normalized = b.phone_normalized
  where coalesce(l.owner_id, b.owner_id) is not null and b.eligible limit 1;
  if v_owner is not null then
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    res := dsales.dsales_repeat_due('mine', null, v_owner);
    assert not exists (select 1 from jsonb_array_elements(res -> 'rows') x where not (x ->> 'mine')::boolean), 'view-as rows belong to that rep';
    reset role;
  end if;
  -- ไม่มีลูกค้าเคสบริการ / B2B
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  res := dsales.dsales_repeat_due('team');
  reset role;
  assert not exists (select 1 from jsonb_array_elements(res -> 'rows') x join dsales.dsales_excluded_customers() e on e.phone = x ->> 'phone'), 'no CS / B2B customers';
end $$;
rollback;
