begin;
-- AI ร่างข้อความ: ตัวอย่างสำนวนของเซลล์ (20261222110000) — สิทธิ์ + รูปแบบผลลัพธ์. Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_tagged uuid; v_l1 uuid; v_l2 uuid; res jsonb; v_ok boolean;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'สำนวน ทดสอบ 1', '0899999981', '0899999981', v_s1, v_s1, now(), 'new') returning id into v_l1;
  -- เซลล์ที่มีลูกค้าตาม tag มากที่สุด (ถ้ามี) → ลีดของเซลล์คนนั้น
  select owner_id into v_tagged from dsales.dsales_customer_base where owner_id is not null group by 1 order by count(*) desc limit 1;
  if v_tagged is not null then
    insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
      values ('self', 'hosttail', 'สำนวน ทดสอบ 2', '0899999982', '0899999982', v_tagged, v_tagged, now(), 'new') returning id into v_l2;
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_style(v_l1); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'other rep -> forbidden';
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  assert dsales.dsales_ai_draft_style(v_l1) = '[]'::jsonb, 'rep without tagged customers -> no samples';
  v_ok := false;
  begin perform dsales.dsales_ai_draft_style(gen_random_uuid()); exception when others then v_ok := sqlerrm = 'not_found'; end;
  assert v_ok, 'unknown lead -> not_found';
  if v_l2 is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    res := dsales.dsales_ai_draft_style(v_l2);
    assert jsonb_typeof(res) = 'array' and jsonb_array_length(res) <= 20, format('array of at most 20, got %s', jsonb_array_length(res));
    assert not exists (select 1 from jsonb_array_elements_text(res) t where char_length(t) > 200 or t ~* 'https?://' or t ~ '\s{2,}'), 'samples are short, single-spaced, no links';
    assert (select count(distinct t) from jsonb_array_elements_text(res) t) = jsonb_array_length(res), 'no duplicates';
  end if;
  reset role;
end $$;
rollback;
