begin;
-- Template โปรโมชั่น (20261222150000): kind ของ template + dsales_ai_draft_promos. Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; j jsonb; res jsonb; v_ok boolean; v_id uuid;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'โปร ทดสอบ', '0899999951', '0899999951', v_s1, v_s1, now(), 'new') returning id into v_l1;
  assert not exists (select 1 from dsales.dsales_templates where kind not in ('message', 'promo')), 'kind values';

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  -- ไม่ส่ง p_kind (เว็บเวอร์ชันเดิม) = message
  j := dsales.dsales_template_save(null, 'hosttail', 'ทดสอบ kind ข้อความ', 'สวัสดีค่ะ {ชื่อ}', true, array['customer']);
  assert j ->> 'kind' = 'message', format('default kind %s', j);
  j := dsales.dsales_template_save(null, 'hosttail', 'ทดสอบ kind โปร', 'ลด 99% เฉพาะทดสอบ', true, array['customer'], 'promo');
  v_id := (j ->> 'id')::uuid;
  assert j ->> 'kind' = 'promo', 'promo kind saved';
  -- แก้โดยไม่ส่ง p_kind = คงค่าเดิม
  j := dsales.dsales_template_save(v_id, 'hosttail', 'ทดสอบ kind โปร', 'ลด 98% เฉพาะทดสอบ', true, array['customer']);
  assert j ->> 'kind' = 'promo' and j ->> 'body' = 'ลด 98% เฉพาะทดสอบ', 'edit keeps kind';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'hosttail', 'x', 'y', true, array['customer'], 'other'); exception when others then v_ok := sqlerrm = 'invalid_template'; end;
  assert v_ok, 'bad kind -> invalid_template';

  -- โปรของแบรนด์เดียวกับลีด: เฉพาะ promo ที่เปิดใช้
  res := dsales.dsales_ai_draft_promos(v_l1);
  assert res -> 0 ->> 'name' = 'ทดสอบ kind โปร' and res -> 0 ->> 'body' = 'ลด 98% เฉพาะทดสอบ', format('newest promo first %s', res);
  assert not exists (select 1 from jsonb_array_elements(res) x where x ->> 'name' = 'ทดสอบ kind ข้อความ'), 'message templates are not promos';
  assert jsonb_array_length(res) <= 5, 'at most 5';
  perform dsales.dsales_template_save(v_id, 'hosttail', 'ทดสอบ kind โปร', 'ลด 98% เฉพาะทดสอบ', false, array['customer']);
  assert not exists (select 1 from jsonb_array_elements(dsales.dsales_ai_draft_promos(v_l1)) x where x ->> 'name' = 'ทดสอบ kind โปร'), 'inactive promo hidden';

  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_promos(v_l1); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'other rep -> forbidden';
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  assert jsonb_typeof(dsales.dsales_ai_draft_promos(v_l1)) = 'array', 'owner can read promos';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'hosttail', 'x', 'y', true, array['customer'], 'promo'); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot save templates';
  reset role;
end $$;
rollback;
