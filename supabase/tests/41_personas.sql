begin;
-- P3 แผน 3.1 Persona จาก CDP (20261221100000_dsales_personas). Rolled back.
-- (a) ตาราง dsales_personas ภายใน: authenticated / anon ไม่มีสิทธิ์
-- (b) refresh = ทุกสมาชิก CDP (ไม่ใช่ test / ลบ / ถูกรวม) ที่ dsales_norm_phone ตรงกับ dsales_customer_base, เบอร์ละ 1 แถว
-- (c) refresh รอบสองติดกันไม่เขียนแถวไหน (คืน 0) และเร็ว < 3 วินาที
-- (d) ลูก / สัตว์เลี้ยง ในตารางตรงกับ cdp (จำนวน) และไม่เก็บชื่อเล่น / ชื่อสัตว์
-- (e) dsales_persona: อายุลูกเป็นเดือน (เวลาไทย), กำหนดคลอด → due + dueInDays, จังหวัดเป็นชื่อไทย, ประกันใกล้หมดก่อน
-- (f) สิทธิ์: เซลล์ = เบอร์ของลีดตัวเอง (อื่น = null), หัวหน้า = ทุกเบอร์, ไม่ใช่สมาชิก = not_member
create temp table _r (k text, v text) on commit drop;
grant all on _r to authenticated;
do $$
declare
  v_admin uuid; v_sales uuid; v_out uuid; v_n int; v_m int; v_ok boolean; t0 timestamptz; v_secs numeric;
  j jsonb; v_today date := (now() at time zone 'Asia/Bangkok')::date; v_phone text; v_other text;
begin
  -- (a)
  assert not has_table_privilege('authenticated', 'dsales.dsales_personas', 'select'), 'authenticated must not read dsales_personas';
  assert not has_table_privilege('anon', 'dsales.dsales_personas', 'select'), 'anon must not read dsales_personas';
  assert not has_function_privilege('authenticated', 'dsales.dsales_refresh_personas()', 'execute'), 'refresh is internal';

  -- (b)
  perform dsales.dsales_refresh_personas();
  select count(*) into v_n from dsales.dsales_personas;
  select count(distinct b.phone_normalized) into v_m
  from cdp.members m join dsales.dsales_customer_base b on b.phone_normalized = dsales.dsales_norm_phone(m.phone)
  where not coalesce(m.is_test, false) and m.deleted_at is null and m.merged_into is null;
  assert v_n = v_m and v_n > 1000, format('personas %s vs matched members %s', v_n, v_m);
  insert into _r values ('personas', v_n::text);

  -- (c)
  t0 := clock_timestamp();
  select dsales.dsales_refresh_personas() into v_n;
  v_secs := extract(epoch from clock_timestamp() - t0);
  insert into _r values ('refresh_s', round(v_secs, 3)::text);
  assert v_n = 0, format('second refresh wrote %s rows', v_n);
  assert v_secs < 3, format('refresh too slow: %s s', v_secs);

  -- (d)
  select count(*) into v_n from dsales.dsales_personas p, jsonb_array_elements(p.children);
  select count(*) into v_m from cdp.bebeplay_children c join cdp.members m on m.id = c.member_id
    join dsales.dsales_personas p on p.member_id = m.id;
  assert v_n = v_m, format('children %s vs cdp %s', v_n, v_m);
  select count(*) into v_n from dsales.dsales_personas p, jsonb_array_elements(p.pets);
  select count(*) into v_m from cdp.hosttail_pets c join dsales.dsales_personas p on p.member_id = c.member_id;
  assert v_n = v_m, format('pets %s vs cdp %s', v_n, v_m);
  assert not exists (select 1 from dsales.dsales_personas p, jsonb_array_elements(p.children) c where c ? 'nickname'), 'no child nickname';
  assert not exists (select 1 from dsales.dsales_personas p, jsonb_array_elements(p.pets) c where c ? 'name'), 'no pet name';

  -- (e) แถวสังเคราะห์ (เบอร์ไม่มีในฐานจริง)
  v_phone := '0899999981';
  insert into dsales.dsales_personas (phone_normalized, member_id, brands, gender, province_code, line_follow, children, pets, warranties)
  values (v_phone, gen_random_uuid(), '{bebeplay,hosttail}', 'female', 'bangkok', true,
    jsonb_build_array(
      jsonb_build_object('born', to_char(v_today - interval '5 months' - interval '3 days', 'YYYY-MM-DD'), 'gender', 'male', 'due', false),
      jsonb_build_object('born', to_char(v_today + 20, 'YYYY-MM-DD'), 'gender', null, 'due', true)),
    jsonb_build_array(jsonb_build_object('species', 'cat', 'breed', 'เปอร์เซีย', 'born', to_char(v_today - interval '2 years', 'YYYY-MM-DD'), 'weightKg', 4.2)),
    jsonb_build_array(
      jsonb_build_object('sku', 'A', 'product', 'ไกล', 'purchasedOn', '2026-01-01', 'expiresOn', to_char(v_today + 300, 'YYYY-MM-DD')),
      jsonb_build_object('sku', 'B', 'product', 'ใกล้', 'purchasedOn', '2026-01-01', 'expiresOn', to_char(v_today + 10, 'YYYY-MM-DD'))));
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_sales from auth.users where id not in (select user_id from dsales.dsales_members) limit 1;
  select id into v_out from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_sales limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_sales, 'sales', 'S1', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, created_by)
    values ('self', 'bebeplay', 'ทดสอบ persona', v_phone, v_phone, v_sales, v_sales, now(), v_sales);
  select phone_normalized into v_other from dsales.dsales_personas
    where phone_normalized <> v_phone and not exists (select 1 from dsales.dsales_leads l where l.phone_normalized = dsales_personas.phone_normalized and l.owner_id = v_sales)
    limit 1;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  j := dsales.dsales_persona(v_phone);
  assert j is not null, 'sales sees persona of own lead';
  assert (j #>> '{children,0,months}')::int = 5 and j #>> '{children,0,due}' = 'false', format('child months, got %s', j -> 'children');
  assert j #>> '{children,1,due}' = 'true' and (j #>> '{children,1,dueInDays}')::int = 20, format('due child, got %s', j -> 'children');
  assert j #>> '{children,1,months}' is null, 'due child has no months';
  assert not (j -> 'children' -> 0) ? 'born', 'born date not returned';
  assert j ->> 'province' = 'กรุงเทพมหานคร', format('province name, got %s', j -> 'province');
  assert (j #>> '{pets,0,months}')::int = 24 and j #>> '{pets,0,species}' = 'cat', format('pet, got %s', j -> 'pets');
  assert j #>> '{warranties,0,sku}' = 'B' and (j #>> '{warranties,0,daysLeft}')::int = 10, format('warranty soonest first, got %s', j -> 'warranties');
  assert j -> 'brands' = '["bebeplay","hosttail"]'::jsonb and (j ->> 'lineFollow')::boolean, format('brands/line, got %s', j);
  assert j ? 'refreshedAt', 'refreshedAt';
  -- (f)
  assert dsales.dsales_persona(v_other) is null, 'sales gets null for a phone without own lead';
  assert dsales.dsales_persona('0800000000') is null, 'unknown phone = null';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert dsales.dsales_persona(v_other) is not null, 'admin sees any persona';
  perform set_config('request.jwt.claims', json_build_object('sub', v_out, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin
    perform dsales.dsales_persona(v_phone);
  exception when others then v_ok := sqlerrm = 'not_member';
  end;
  assert v_ok, 'non-member -> not_member';
  reset role;
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 41_personas' from _r;
rollback;
