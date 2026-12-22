begin;
-- AI ร่างข้อความ: ข้อมูลเชิงขาย (20261222120000) — สิทธิ์ + รูปแบบผลลัพธ์กับลูกค้าจริงที่ซื้อหลายครั้ง. Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; v_phone text; res jsonb; v_ok boolean;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ข้อมูลขาย ทดสอบ 1', '0899999991', '0899999991', v_s1, v_s1, now(), 'new') returning id into v_l1;
  -- ลูกค้าจริงที่ซื้อ ≥ 3 วัน และยังไม่มีลีด
  select p.phone into v_phone from public.lendi_purchase_lines p
  where p.txn_date is not null and not exists (select 1 from dsales.dsales_leads x where x.phone_normalized = p.phone)
  group by p.phone having count(distinct p.txn_date) >= 3 order by count(distinct p.txn_date) desc, p.phone limit 1;
  assert v_phone is not null, 'need a repeat buyer without a lead';
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ข้อมูลขาย ทดสอบ 2', v_phone, v_phone, v_s1, v_s1, now(), 'new') returning id into v_l2;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_insights(v_l1); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'other rep -> forbidden';
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_insights(gen_random_uuid()); exception when others then v_ok := sqlerrm = 'not_found'; end;
  assert v_ok, 'unknown lead -> not_found';
  res := dsales.dsales_ai_draft_insights(v_l1);
  assert res -> 'cycleDays' = 'null'::jsonb and res -> 'daysSinceLast' = 'null'::jsonb and res -> 'replyHour' = 'null'::jsonb, format('made-up phone has no history %s', res);
  assert res -> 'repeat' = '[]'::jsonb and res -> 'alsoBought' = '[]'::jsonb and res -> 'warranties' = '[]'::jsonb and res -> 'sent' = '[]'::jsonb, 'empty lists';
  assert jsonb_typeof(res -> 'approved') = 'array' and jsonb_array_length(res -> 'approved') <= 5, 'approved templates';
  assert not exists (select 1 from jsonb_array_elements(res -> 'approved') t where char_length(t ->> 'body') > 400), 'template body capped';
  res := dsales.dsales_ai_draft_insights(v_l2);
  assert (res ->> 'cycleDays')::int >= 0 and (res ->> 'daysSinceLast')::int >= 0, format('repeat buyer has a cycle %s', res);
  assert jsonb_array_length(res -> 'repeat') <= 3 and jsonb_array_length(res -> 'alsoBought') <= 5, 'list caps';
  assert not exists (select 1 from jsonb_array_elements(res -> 'alsoBought') a where (a ->> 'buyers')::int < 3), 'alsoBought needs >= 3 buyers';
  assert not exists (select 1 from jsonb_array_elements(res -> 'repeat') a where (a ->> 'times')::int < 2), 'repeat needs >= 2 days';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert dsales.dsales_ai_draft_insights(v_l2) ? 'approved', 'admin reads any lead';
  reset role;
end $$;
rollback;
