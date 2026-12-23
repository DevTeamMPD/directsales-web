begin;
-- บันทึกล่าสุด: สิ่งที่ AI เสนอ + ลูกค้าตอบหรือยัง (20261223100000). Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; v_tpl uuid; v_ai uuid; v_b1 uuid; v_b2 uuid; v_q1 uuid; v_q2 uuid; v_q3 uuid;
  res jsonb; v_ok boolean; v_ms bigint;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ส่งล่าสุด 1', '0899999951', '0899999951', v_s1, v_s1, now(), 'following') returning id into v_l1;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'hosttail', 'ส่งล่าสุด 2', '0899999952', '0899999952', v_s2, v_s2, now(), 'following') returning id into v_l2;
  assert not has_table_privilege('authenticated', 'dsales.dsales_outreach_meta', 'select'), 'meta is internal';
  assert not has_function_privilege('anon', 'dsales.dsales_leads_last_sent(uuid[])', 'execute'), 'anon cannot call';
  select id into v_tpl from dsales.dsales_templates where brand = 'hosttail' and active order by created_at limit 1;
  select (value #>> '{}')::uuid into v_ai from dsales.dsales_settings where key = 'ai_draft_template_hosttail';
  -- ห้องที่มีข้อความลูกค้าอยู่จริง (ใช้ตรวจ repliedDate) — ไม่มีก็ใช้เลขสมมุติ
  select c.ms_id into v_ms from dsales.dsales_chat_messages_v c where c.dir = 'customer' order by c.id desc limit 1;
  v_ms := coalesce(v_ms, 999000111);
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total) values (v_s1, v_tpl, 'hosttail', 1) returning id into v_b1;
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total) values (v_s1, v_ai, 'hosttail', 2) returning id into v_b2;
  -- เก่า: ส่งด้วย template · ใหม่กว่า: AI ร่าง (มี meta) · ใหม่สุดแต่เป็นโหมดทดสอบ = ไม่นับ
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, message_text, requested_by, status, sent_at)
    values (v_b1, v_l1, '0899999951', v_ms, 'เก่า', v_s1, 'sent', now() - interval '5 days') returning id into v_q1;
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, message_text, requested_by, status, sent_at)
    values (v_b2, v_l1, '0899999951', v_ms, 'ใหม่', v_s1, 'sent', now() - interval '400 days') returning id into v_q2;
  update dsales.dsales_outreach_queue set sent_at = now() - interval '2 days' where id = v_q2;
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, message_text, requested_by, status, sent_at, test_redirect)
    values (v_b2, v_l1, '0899999951', v_ms, 'ทดสอบ', v_s1, 'sent', now(), true) returning id into v_q3;
  insert into dsales.dsales_outreach_meta (queue_id, offer, promo) values (v_q2, 'ทรายแมว — ถึงรอบซื้อซ้ำ', 'Hosttail ส่วนลด15%');
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, message_text, requested_by, status, sent_at)
    values (v_b1, v_l2, '0899999952', 999000222, 'ของ S2', v_s2, 'sent', now() - interval '1 day');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  res := dsales.dsales_leads_last_sent(array[v_l1, v_l2, gen_random_uuid()]);
  assert (select count(*) from jsonb_object_keys(res)) = 1 and res ? v_l1::text, format('rep sees only own leads %s', res);
  assert (res -> v_l1::text ->> 'ai')::boolean and res -> v_l1::text ->> 'template' is null, 'latest real send is the AI one';
  assert res -> v_l1::text ->> 'offer' = 'ทรายแมว — ถึงรอบซื้อซ้ำ' and res -> v_l1::text ->> 'promo' = 'Hosttail ส่วนลด15%', 'offer / promo';
  assert res -> v_l1::text ->> 'sentDate' = to_char((now() - interval '2 days') at time zone 'Asia/Bangkok', 'YYYY-MM-DD'), 'sentDate in Bangkok time';
  assert dsales.dsales_leads_last_sent('{}'::uuid[]) = '{}'::jsonb and dsales.dsales_leads_last_sent(null) = '{}'::jsonb, 'empty input';
  v_ok := false;
  begin perform dsales.dsales_leads_last_sent(array(select gen_random_uuid() from generate_series(1, 101))); exception when others then v_ok := sqlerrm = 'batch_too_large'; end;
  assert v_ok, '101 leads -> batch_too_large';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  res := dsales.dsales_leads_last_sent(array[v_l1, v_l2]);
  assert (select count(*) from jsonb_object_keys(res)) = 2, 'admin sees every lead';
  assert not (res -> v_l2::text ->> 'ai')::boolean and res -> v_l2::text ->> 'template' is not null and res -> v_l2::text ->> 'offer' is null, 'template send has the template name';
  assert res -> v_l2::text ->> 'repliedDate' is null, 'no reply in a room with no messages';
  reset role;
  -- repliedDate: ย้ายเวลาส่งไปก่อนข้อความลูกค้าล่าสุดของห้องจริง (ถ้ามีห้องจริง)
  if exists (select 1 from dsales.dsales_chat_messages_v c where c.ms_id = v_ms and c.dir = 'customer') then
    update dsales.dsales_outreach_queue set sent_at = (select max(c.time) from dsales.dsales_chat_messages_v c where c.ms_id = v_ms and c.dir = 'customer') - interval '1 hour' where id = v_q2;
    update dsales.dsales_outreach_queue set sent_at = sent_at - interval '900 days' where id = v_q1;
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
    res := dsales.dsales_leads_last_sent(array[v_l1]);
    reset role;
    assert res -> v_l1::text ->> 'repliedDate' is not null, 'a customer message after the send counts as a reply';
  end if;
  -- ส่งเข้าคิวพร้อม offer / promo → เก็บลง meta (ใช้ลีดจริงที่ส่งได้ ถ้ามี)
  declare v_real uuid; r2 jsonb; begin
    select l.id into v_real from dsales.dsales_leads l
    where l.owner_id is not null and l.status <> 'won'
      and not exists (select 1 from dsales.dsales_outreach_queue q where q.phone_normalized = l.phone_normalized and q.status in ('queued', 'sending'))
      and not exists (select 1 from dsales.dsales_excluded_customers(l.phone_normalized))
      and exists (select 1 from dsales.dsales_outreach_room(l.phone_normalized, l.brand) r where r.skip is null and r.ms_id is not null)
    order by l.created_at desc limit 1;
    if v_real is not null then
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
      r2 := dsales.dsales_ai_draft_send(jsonb_build_array(jsonb_build_object('lead', v_real, 'text', 'ทดสอบ meta', 'offer', '  สินค้า ก  ', 'promo', 'โปร ข')));
      reset role;
      assert (r2 ->> 'queued')::int = 1, format('queued %s', r2);
      assert exists (select 1 from dsales.dsales_outreach_meta m join dsales.dsales_outreach_queue q on q.id = m.queue_id
                     where q.lead_id = v_real and q.status = 'queued' and m.offer = 'สินค้า ก' and m.promo = 'โปร ข'), 'meta saved with the queue row';
    end if;
  end;
end $$;
rollback;
