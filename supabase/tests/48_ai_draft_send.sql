begin;
-- AI ร่างหลายคน → ส่งที่ตรวจแล้วเข้าคิว (20261222160000): สิทธิ์ + เหตุผลข้าม + แถวคิวใช้ข้อความรายคน. Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; v_l3 uuid; res jsonb; v_ok boolean; v_real uuid; v_phone text; v_brand text; v_q int;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ส่งร่าง ทดสอบ 1', '0899999941', '0899999941', v_s1, v_s1, now(), 'new') returning id into v_l1;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ส่งร่าง ทดสอบ 2', '0899999942', '0899999942', v_s2, v_s2, now(), 'new') returning id into v_l2;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, status)
    values ('self', 'hosttail', 'ส่งร่าง ทดสอบ 3', '0899999943', '0899999943', 'new') returning id into v_l3;
  assert (select count(*) from dsales.dsales_settings where key in ('ai_draft_template_bebeplay', 'ai_draft_template_hosttail')) = 2, 'internal templates registered';
  assert not exists (select 1 from dsales.dsales_templates t join dsales.dsales_settings s on s.key like 'ai_draft_template_%' and (s.value #>> '{}')::uuid = t.id where t.active), 'internal templates are inactive';

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_draft_send('[]'::jsonb); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'empty -> invalid_input';
  v_ok := false;
  begin perform dsales.dsales_ai_draft_send((select jsonb_agg(jsonb_build_object('lead', gen_random_uuid(), 'text', 'x')) from generate_series(1, 21))); exception when others then v_ok := sqlerrm = 'batch_too_large'; end;
  assert v_ok, '21 items -> batch_too_large';
  -- เซลล์: ลีดของคนอื่น = taken · ไม่มีเจ้าของ = not_owned · ไม่พบ = not_found · ข้อความว่าง / มีช่องค้าง · เบอร์สมมุติไม่มีห้องแชต
  res := dsales.dsales_ai_draft_send(jsonb_build_array(
    jsonb_build_object('lead', v_l2, 'text', 'สวัสดีค่ะ'), jsonb_build_object('lead', v_l3, 'text', 'สวัสดีค่ะ'),
    jsonb_build_object('lead', gen_random_uuid(), 'text', 'สวัสดีค่ะ'), jsonb_build_object('lead', v_l1, 'text', 'สวัสดีค่ะ [โปรปัจจุบัน]')));
  assert (res ->> 'queued')::int = 0 and res -> 'batches' = '[]'::jsonb, format('nothing queued %s', res);
  assert (select jsonb_agg(x ->> 'reason' order by x ->> 'reason') from jsonb_array_elements(res -> 'skipped') x) = '["not_found", "not_owned", "open_slot", "taken"]'::jsonb, format('skip reasons %s', res -> 'skipped');
  res := dsales.dsales_ai_draft_send(jsonb_build_array(jsonb_build_object('lead', v_l1, 'text', '   ')));
  assert res -> 'skipped' -> 0 ->> 'reason' = 'invalid_text', 'blank text';
  res := dsales.dsales_ai_draft_send(jsonb_build_array(jsonb_build_object('lead', v_l1, 'text', 'สวัสดีค่ะ')));
  assert (res ->> 'queued')::int = 0 and res -> 'skipped' -> 0 ->> 'reason' in ('no_chat_room', 'window_closed', 'customer_not_found'), format('made-up phone has no room %s', res);
  reset role;
  assert not exists (select 1 from dsales.dsales_outreach_queue where lead_id in (v_l1, v_l2, v_l3)), 'no queue rows for skipped items';

  -- ลีดจริงที่มีห้องส่งได้ (ถ้ามี): หัวหน้าส่งแทนเจ้าของ → แถวคิวใช้ข้อความที่ส่งมา + ชุดส่งมี template ภายใน
  select l.id, l.phone_normalized, l.brand into v_real, v_phone, v_brand
  from dsales.dsales_leads l
  where l.owner_id is not null and l.status <> 'won'
    and not exists (select 1 from dsales.dsales_outreach_queue q where q.phone_normalized = l.phone_normalized and q.status in ('queued', 'sending'))
    and not exists (select 1 from dsales.dsales_excluded_customers(l.phone_normalized))
    and exists (select 1 from dsales.dsales_outreach_room(l.phone_normalized, l.brand) r where r.skip is null and r.ms_id is not null)
  order by l.created_at desc limit 1;
  if v_real is not null then
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    res := dsales.dsales_ai_draft_send(jsonb_build_array(jsonb_build_object('lead', v_real, 'text', '  ทดสอบร่าง AI รายคน  '), jsonb_build_object('lead', v_real, 'text', 'ซ้ำ')));
    assert (res ->> 'queued')::int = 1 and jsonb_array_length(res -> 'batches') = 1, format('queued once %s', res);
    reset role;
    select count(*) into v_q from dsales.dsales_outreach_queue q join dsales.dsales_outreach_batches b on b.id = q.batch_id
      where q.lead_id = v_real and q.status = 'queued' and q.message_text = 'ทดสอบร่าง AI รายคน' and q.kind = 'customer' and q.requested_by = v_admin
        and b.total = 1 and b.brand = v_brand
        and b.template_id = (select (value #>> '{}')::uuid from dsales.dsales_settings where key = 'ai_draft_template_' || v_brand);
    assert v_q = 1, 'queue row carries the reviewed text under the internal template';
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    res := dsales.dsales_ai_draft_send(jsonb_build_array(jsonb_build_object('lead', v_real, 'text', 'อีกครั้ง')));
    assert res -> 'skipped' -> 0 ->> 'reason' = 'already_queued', 'second send -> already_queued';
    reset role;
  end if;
end $$;
rollback;
