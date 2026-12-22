begin;
-- AI ร่างข้อความ (20261222100000): context (สิทธิ์เจ้าของลีด/หัวหน้า, ข้อมูล CDP) / save / เพดานต่อวัน / ตารางภายในไม่มี grant. Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; ctx jsonb; res jsonb; v_ok boolean; v_phone text; v_n int;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status, interest)
    values ('self', 'hosttail', 'ร่าง ทดสอบ 1', '0899999971', '0899999971', v_s1, v_s1, now() - interval '2 days', 'following', 'ทรายแมว') returning id into v_l1;
  insert into dsales.dsales_interactions (lead_id, rep_id, type, result, note) values (v_l1, v_s1, 'chat', 'ส่งโปรโมชันแล้ว', 'ขอดูโปรก่อน');
  -- สมาชิก CDP (Bebeplay) ที่ยังไม่มีลีด และไม่ได้ถอนความยินยอม → ลีดเบอร์เดียวกัน (อ่าน cdp อย่างเดียว)
  select regexp_replace(m.phone, '\D', '', 'g') into v_phone
  from cdp.members m join cdp.member_brands mb on mb.member_id = m.id and mb.brand_id = 'bebeplay'
  where m.status = 'active' and not coalesce(m.is_test, false) and m.deleted_at is null and m.phone ~ '^0\d{9}$'
    and not exists (select 1 from dsales.dsales_leads x where ltrim(x.phone_normalized, '0') = ltrim(m.phone, '0'))
    and not exists (select 1 from cdp.member_consents_current c where c.member_id = m.id and c.consent_type = 'personal_data' and not c.granted)
    and (select count(*) from cdp.members m2 where m2.phone = m.phone) = 1
  order by m.created_at limit 1;
  assert v_phone is not null, 'need one CDP member without a lead';
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'bebeplay', 'ร่าง ทดสอบ CDP', v_phone, v_phone, v_s1, v_s1, now(), 'new') returning id into v_l2;

  assert not has_table_privilege('authenticated', 'dsales.dsales_ai_drafts', 'select'), 'drafts table is internal';

  set local role authenticated;
  -- เซลล์คนอื่น → forbidden (ทั้ง context และ save)
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_context(v_l1); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'other rep context -> forbidden';
  v_ok := false;
  begin perform dsales.dsales_ai_draft_save(v_l1, '{"draft":"x"}'::jsonb, '{}'::jsonb); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'other rep save -> forbidden';

  -- เจ้าของลีด
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  ctx := dsales.dsales_ai_draft_context(v_l1);
  assert ctx ->> 'id' = v_l1::text and ctx ->> 'brand' = 'hosttail' and ctx ->> 'interest' = 'ทรายแมว', format('lead fields %s', ctx);
  assert ctx -> 'logs' -> 0 ->> 'note' = 'ขอดูโปรก่อน', 'logs included';
  assert jsonb_typeof(ctx -> 'chat') = 'array' and jsonb_typeof(ctx -> 'buys') = 'array', 'arrays present';
  assert ctx ? 'cdp' and ctx ? 'rfm' and ctx -> 'cdp' = 'null'::jsonb, 'no CDP member for a made-up phone';
  ctx := dsales.dsales_ai_draft_context(v_l2);
  assert ctx -> 'cdp' ->> 'memberSince' ~ '^\d{4}-\d{2}-\d{2}$', format('CDP member data %s', ctx -> 'cdp');
  assert jsonb_typeof(ctx -> 'cdp' -> 'children') = 'array' and ctx -> 'cdp' -> 'pets' = '[]'::jsonb, 'bebeplay lead: children only';
  v_ok := false;
  begin perform dsales.dsales_ai_draft_context(gen_random_uuid()); exception when others then v_ok := sqlerrm = 'not_found'; end;
  assert v_ok, 'unknown lead -> not_found';

  -- save: ต้องมีข้อความ · ไม่เปลี่ยนลีด ไม่เขียน interaction
  v_ok := false;
  begin perform dsales.dsales_ai_draft_save(v_l1, '{"draft":"  "}'::jsonb, '{}'::jsonb); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'empty draft -> invalid_input';
  res := dsales.dsales_ai_draft_save(v_l1, jsonb_build_object('draft', 'สวัสดีค่ะ', 'tone', 'friendly', 'reason', 'r', 'summary', jsonb_build_array('a', 'b')),
                                     jsonb_build_object('model', 'claude-haiku-5-5', 'input_tokens', 1200, 'output_tokens', 300));
  assert res ->> 'id' is not null, 'save returns id';
  reset role;
  assert (select draft = 'สวัสดีค่ะ' and created_by = v_s1 and input_tokens = 1200 and jsonb_array_length(summary) = 2
          from dsales.dsales_ai_drafts where id = (res ->> 'id')::uuid), 'draft row';
  assert (select status from dsales.dsales_leads where id = v_l1) = 'following', 'lead status untouched';
  select count(*) into v_n from dsales.dsales_interactions where lead_id = v_l1;
  assert v_n = 1, 'no interaction written';

  -- หัวหน้าอ่านได้ทุกลีด · เพดานต่อวัน
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert dsales.dsales_ai_draft_context(v_l1) ->> 'id' = v_l1::text, 'admin reads any lead';
  reset role;
  update dsales.dsales_settings set value = to_jsonb((select count(*) from dsales.dsales_ai_drafts
    where created_at >= ((now() at time zone 'Asia/Bangkok')::date::timestamp at time zone 'Asia/Bangkok'))) where key = 'ai_draft_daily_limit';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_context(v_l1); exception when others then v_ok := sqlerrm = 'ai_draft_daily_limit'; end;
  assert v_ok, 'daily limit reached';
  reset role;
end $$;
rollback;
