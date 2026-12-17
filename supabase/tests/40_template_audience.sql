-- template ใช้กับ ลูกค้าเก่า (customer) / ลูกค้าใหม่ (new_lead) + จำนวนชุดที่ใช้ส่ง (20261217100000)
begin;
do $$
declare
  v_admin uuid; v_sales uuid; v_c uuid; v_nl uuid; t jsonb; v_list jsonb; v_ok boolean; v_u jsonb; v_aud text[];
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_sales from auth.users where id not in (select user_id from dsales.dsales_members) limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_sales, 'sales', 'Test Sales 40', true);

  -- ค่าเริ่มต้น = ทั้ง 2 กลุ่ม (template เดิมทุกอันได้ค่านี้ตอน migration)
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('bebeplay', 't40 default', 'x', v_admin) returning audience into v_aud;
  assert v_aud = array['customer', 'new_lead'], 'default audience = both';

  -- check constraint
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't40 e', 'x', v_admin, '{}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'empty audience rejected';
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't40 o', 'x', v_admin, '{other}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'unknown audience rejected';
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't40 d', 'x', v_admin, '{customer,customer}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'duplicate audience rejected';

  -- template ลูกค้าเก่าอย่างเดียว / ลูกค้าใหม่อย่างเดียว + ชุดส่ง 2 ชุด (customer + new_lead)
  insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't40 customer', 'x', v_admin, '{customer}') returning id into v_c;
  insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't40 new lead', 'x', v_admin, '{new_lead}') returning id into v_nl;
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total, kind) values (v_admin, v_nl, 'bebeplay', 1, 'new_lead');
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total, kind, created_at) values (v_admin, v_nl, 'bebeplay', 1, 'customer', now() + interval '1 minute');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- json คืน audience
  v_list := dsales.dsales_templates_list('bebeplay');
  assert (select e -> 'audience' from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text) = '["customer"]'::jsonb, 'json has audience';

  -- list กรอง audience
  v_list := dsales.dsales_templates_list('bebeplay', 'customer');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text), 'customer list has the customer template';
  assert not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'customer list hides new-lead-only template';
  v_list := dsales.dsales_templates_list(null, 'new_lead');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'new_lead list (every brand) has it';
  assert not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text), 'new_lead list hides customer-only';
  v_ok := false;
  begin perform dsales.dsales_templates_list(null, 'other'); exception when others then v_ok := sqlerrm = 'invalid_audience'; end;
  assert v_ok, 'unknown audience filter -> invalid_audience';

  -- save: สร้างพร้อม audience, แก้แบบไม่ส่ง audience = คงเดิม, เรียงลำดับ + ตัดซ้ำ
  t := dsales.dsales_template_save(null, 'bebeplay', 't40 save', 'สวัสดี {ชื่อ}', true, array['new_lead']);
  assert t -> 'audience' = '["new_lead"]'::jsonb, 'create with audience';
  t := dsales.dsales_template_save((t ->> 'id')::uuid, 'bebeplay', 't40 save v2', 'สวัสดี', true);
  assert t -> 'audience' = '["new_lead"]'::jsonb and t ->> 'name' = 't40 save v2', '5-arg edit keeps audience';
  t := dsales.dsales_template_save((t ->> 'id')::uuid, 'bebeplay', 't40 save v3', 'สวัสดี', true, array['new_lead', 'customer', 'customer']);
  assert t -> 'audience' = '["customer", "new_lead"]'::jsonb, 'audience sorted + deduplicated';
  t := dsales.dsales_template_save(null, 'hosttail', 't40 both', 'x', true);
  assert t -> 'audience' = '["customer", "new_lead"]'::jsonb, 'create without audience = both';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'bebeplay', 'x', 'y', true, array['other']); exception when others then v_ok := sqlerrm = 'invalid_template'; end;
  assert v_ok, 'bad audience -> invalid_template';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'bebeplay', 'x', 'y', true, array[]::text[]); exception when others then v_ok := sqlerrm = 'invalid_template'; end;
  assert v_ok, 'empty audience -> invalid_template';

  -- usage: นับทุก kind, last_used_at = ชุดล่าสุด, ไม่มีชุด = ไม่อยู่ในรายการ
  v_u := (select e from jsonb_array_elements(dsales.dsales_template_usage()) e where e ->> 'template_id' = v_nl::text);
  assert (v_u ->> 'batches')::int = 2, 'usage counts every kind';
  assert (v_u ->> 'last_used_at')::timestamptz > now(), 'last_used_at = newest batch';
  assert not exists (select 1 from jsonb_array_elements(dsales.dsales_template_usage()) e where e ->> 'template_id' = v_c::text), 'unused template not listed';

  -- เซลล์เรียก usage ไม่ได้
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_template_usage(); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot read usage';
  v_list := dsales.dsales_templates_list('bebeplay', 'new_lead');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'sales sees active new-lead template';
  reset role;

  -- สิทธิ์ execute
  assert not has_function_privilege('anon', 'dsales.dsales_template_usage()', 'execute'), 'anon cannot call usage';
  assert has_function_privilege('authenticated', 'dsales.dsales_template_usage()', 'execute'), 'authenticated can call usage';
  assert not has_function_privilege('anon', 'dsales.dsales_template_save(uuid, text, text, text, boolean, text[])', 'execute'), 'anon cannot save';
  assert has_function_privilege('authenticated', 'dsales.dsales_templates_list(text, text)', 'execute'), 'authenticated can list';
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'dsales' and p.proname = 'dsales_template_save' and p.pronargs = 5), 'old 5-arg overload dropped';
  raise notice 'OK 40_template_audience';
end $$;
rollback;
