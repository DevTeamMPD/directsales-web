begin;
-- Segment "ลูกค้าใหม่" (20261204100000). Rolled back.
-- ห้องปลอม ms_id ติดลบ:
--  -9101 FB  ทักเมื่อ 1 วัน, tag Admin_ZZT (ผูก s1), มีข้อความโฆษณา (params escape เพี้ยน) → open, owner s1, post/ad_title
--  -9102 FB  ทักเมื่อ 6 วัน, ไม่มี tag                      → urgent, owner null
--  -9103 FB  ทักเมื่อ 8 วัน, ไม่มี tag                      → expired
--  -9104 Line ทักเมื่อ 10 วัน, tag Admin_ZZT                → none, silent_days 10
--  -9105 Line ทักเมื่อ 31 วัน                               → ไม่เข้า (เกิน 30 วัน)
--  -9106 Shopee ทักเมื่อ 1 วัน                              → ไม่เข้า (ช่องทาง)
--  -9107 FB  ทักเมื่อ 1 วัน, tag ปิดการขาย                  → ไม่เข้า
--  -9108 FB  ทักเมื่อ 1 วัน, tag CS_ทดสอบ                   → ไม่เข้า (prefix CS_)
--  -9109 FB  ทักเมื่อ 1 วัน, ผูกเบอร์ที่มี order             → ไม่เข้า
--  -9110 FB  แอดมินส่งอย่างเดียว ลูกค้าไม่เคยพิมพ์          → ไม่เข้า
--  -9111 FB  fetched_at/last_time เก่า 3 วัน แต่มีข้อความลูกค้าใหม่ (id > watermark) ทักเมื่อ 1 วัน → open, owner null
create temp table _r (k text, v text) on commit drop;
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_ok boolean; v_n bigint; c record; r record; j jsonb; v_mid bigint;
  ad text := '{"simple":"[ข้อมูลในระบบ]","functionName":"open_ad","params":"{\"ad_title\":\"VDO ทดสอบ\",\"post_id\":\"999000111\",\"photo_url\":\"[link]\"}"}';
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select user_id into v_s1 from dsales.dsales_members where role <> 'admin' and active order by created_at limit 1;
  select user_id into v_s2 from dsales.dsales_members where role <> 'admin' and active and user_id <> v_s1 order by created_at limit 1;
  assert v_admin is not null and v_s1 is not null and v_s2 is not null, 'need 1 admin + 2 sales members';
  update dsales.dsales_members set jst_tags = jst_tags || array['Admin_ZZT'] where user_id = v_s1;
  -- รอบก่อน = 1 นาทีที่แล้ว → ห้องที่ fetched_at = now() เป็น candidate
  insert into dsales.dsales_settings (key, value) values ('new_leads_refreshed_at', to_jsonb(now() - interval '1 minute'))
    on conflict (key) do update set value = excluded.value;
  -- watermark ข้อความ = id ล่าสุดตอนนี้ → ข้อความของ -9111 (id สูงกว่ามาก ไม่ชนของจริง) เป็นข้อความใหม่
  select coalesce(max(id), 0) into v_mid from public.iim_messages;
  insert into dsales.dsales_settings (key, value) values ('new_leads_last_msg_id', to_jsonb(v_mid))
    on conflict (key) do update set value = excluded.value;
  -- ทุกช่องทาง 30 วัน (new_lead_max_days) — LINE 120 วันตรวจใน 37_new_leads_line_120d.sql
  insert into dsales.dsales_settings (key, value) values ('new_lead_max_days_by_channel', '{}'::jsonb)
    on conflict (key) do update set value = excluded.value;

  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9101, 'ZZ ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[{"text":"Admin_ZZT","color":"blue"},{"text":"Ad response","color":"grey"}]', now() + interval '7 hours', now()),
    (-9102, 'ZZ ลูกค้า 2', 'Facebook', 'Host Tail', '[]', now() + interval '7 hours', now()),
    (-9103, 'ZZ ลูกค้า 3', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9104, 'ZZ ลูกค้า 4', 'Line', 'Bebeplayofficial', '[{"text":"Admin_ZZT","color":"blue"}]', now() + interval '7 hours', now()),
    (-9105, 'ZZ ลูกค้า 5', 'Line', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9106, 'ZZ ลูกค้า 6', 'Shopee', 'SH_bebeplay', '[]', now() + interval '7 hours', now()),
    (-9107, 'ZZ ลูกค้า 7', 'Facebook', 'Bebeplayofficial', '[{"text":"ปิดการขาย","color":"red"}]', now() + interval '7 hours', now()),
    (-9108, 'ZZ ลูกค้า 8', 'Facebook', 'Bebeplayofficial', '[{"text":"CS_ทดสอบ","color":"red"}]', now() + interval '7 hours', now()),
    (-9109, 'ZZ ลูกค้า 9', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9110, 'ZZ ลูกค้า 10', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9111, 'ZZ ลูกค้า 11', 'Facebook', 'Bebeplayofficial', '[]', now() - interval '3 days' + interval '7 hours', now() - interval '3 days');
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-91011, -9101, now() - interval '2 days' + interval '7 hours', 'customer', 'system', ad),
    (-91012, -9101, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'สนใจคอก Homie ค่ะ'),
    (-91013, -9101, now() - interval '1 day' + interval '7 hours' + interval '5 minutes', 'admin', 'txt', 'ได้เลยค่ะ'),
    (-91021, -9102, now() - interval '6 days' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (-91031, -9103, now() - interval '8 days' + interval '7 hours', 'customer', 'txt', 'ขอดูรูป'),
    (-91041, -9104, now() - interval '10 days' + interval '7 hours', 'customer', 'txt', 'สอบถามค่ะ'),
    (-91051, -9105, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'เก่ามาก'),
    (-91061, -9106, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'shopee'),
    (-91071, -9107, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'โอนแล้ว'),
    (-91081, -9108, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ของเสีย'),
    (-91091, -9109, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ซื้อซ้ำ'),
    (-91101, -9110, now() - interval '1 day' + interval '7 hours', 'admin', 'txt', 'โปรใหม่ค่ะ'),
    (v_mid + 1000000, -9111, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ยังมีของไหมคะ');
  insert into dsales.dsales_customer_base (phone_normalized, name, order_count, dormant_days, last_order_date)
    values ('0899999341', 'ZZ มี order', 2, 40, current_date - 40);
  insert into dsales.dsales_chat_links (ms_id, phone_normalized, method, evidence, confidence)
    values (-9109, '0899999341', 'manual', 'test', 'high');

  -- 1) refresh รอบแรก
  j := dsales.dsales_refresh_new_leads();
  insert into _r values ('refresh1', j::text);
  assert (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id < 0) = array[-9101, -9102, -9103, -9104, -9111]::bigint[],
         format('only 5 test rooms qualify, got %s', (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id < 0));
  select * into c from dsales.dsales_new_leads where ms_id = -9101;
  assert c.owner_tag = 'Admin_ZZT' and c.owner_id = v_s1, format('owner from tag, got %s / %s', c.owner_tag, c.owner_id);
  assert c.channel = 'Facebook' and c.brand = 'bebeplay' and c.name = 'ZZ ลูกค้า 1', format('room fields, got %s %s %s', c.channel, c.brand, c.name);
  assert c.post_id = '999000111' and c.ad_title = 'VDO ทดสอบ', format('ad from escaped params, got %s / %s', c.post_id, c.ad_title);
  assert c.last_customer_text = 'สนใจคอก Homie ค่ะ', format('last customer text, got %s', c.last_customer_text);
  assert abs(extract(epoch from (now() - interval '1 day') - c.last_customer_at)) < 5, format('last_customer_at -7h corrected, got %s', c.last_customer_at);
  assert abs(extract(epoch from (now() - interval '2 days') - c.first_customer_at)) < 5, format('first_customer_at, got %s', c.first_customer_at);
  assert (select brand from dsales.dsales_new_leads where ms_id = -9102) = 'hosttail', 'page Host Tail → hosttail';
  assert exists (select 1 from dsales.dsales_new_leads where ms_id = -9111 and owner_id is null),
         'room with a new customer message but stale fetched_at is picked up by the message-id watermark';

  -- 2) รอบที่สองไม่มีอะไรเปลี่ยน → ไม่เขียนทับ (refreshed_at เดิม)
  j := dsales.dsales_refresh_new_leads();
  assert (j ->> 'upserted')::int = 0 and (j ->> 'owner_changed')::int = 0, format('second refresh writes nothing, got %s', j);

  -- 3) ติด tag ปิดการขายทีหลัง → ออกจาก Segment
  update public.iim_sessions set tags = '[{"text":"ปิดการขาย","color":"red"}]', fetched_at = now() where ms_id = -9103;
  j := dsales.dsales_refresh_new_leads();
  assert not exists (select 1 from dsales.dsales_new_leads where ms_id = -9103), 'closed tag removes the room';
  update public.iim_sessions set tags = '[]', fetched_at = now() where ms_id = -9103;
  j := dsales.dsales_refresh_new_leads();
  assert exists (select 1 from dsales.dsales_new_leads where ms_id = -9103), 'room comes back when the tag is removed';

  -- 4) RPC: สถานะนาฬิกาและสิทธิ์
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  select * into r from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า', 50, 0) x where x.ms_id = -9101;
  assert r.win = 'open' and r.hours_left between 143 and 145, format('9101 open ~144h left, got %s %s', r.win, r.hours_left);
  assert (select count(*) from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า', 50, 0)) = 2, 'sales sees own 2 rooms (9101, 9104)';
  select * into r from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า 4', 50, 0);
  assert r.win = 'none' and r.hours_left is null and r.silent_days = 10, format('line room: none / 10 days, got %s %s %s', r.win, r.hours_left, r.silent_days);
  v_ok := false;
  begin perform dsales.dsales_new_leads_list('all', null, null, null, 1, 0); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot list all';
  v_ok := false;
  begin perform dsales.dsales_new_leads_list(v_s2::text, null, null, null, 1, 0); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot list another rep';

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select array_agg(x.ms_id order by x.ms_id desc) from dsales.dsales_new_leads_list('none', null, null, 'ZZ ลูกค้า', 50, 0) x) = array[-9102, -9103, -9111]::bigint[],
         'admin: untagged rooms';
  select * into r from dsales.dsales_new_leads_list('none', null, 'urgent', 'ZZ ลูกค้า', 50, 0);
  assert r.ms_id = -9102 and r.win = 'urgent' and r.hours_left between 23 and 25, format('6 days → urgent ~24h, got %s %s %s', r.ms_id, r.win, r.hours_left);
  select * into r from dsales.dsales_new_leads_list('none', null, 'expired', 'ZZ ลูกค้า', 50, 0);
  assert r.ms_id = -9103 and r.win = 'expired', format('8 days → expired, got %s %s', r.ms_id, r.win);
  assert (select count(*) from dsales.dsales_new_leads_list(v_s1::text, null, null, 'ZZ ลูกค้า', 50, 0)) = 2, 'admin views s1';
  assert (select count(*) from dsales.dsales_new_leads_list('all', 'hosttail', null, 'ZZ ลูกค้า', 50, 0)) = 1, 'brand filter';
  -- ลำดับ: open/urgent ตามเวลาที่เหลือน้อยก่อน → none → expired (-9111 กับ -9101 เวลาเท่ากัน → ms_id น้อยก่อน)
  assert (select array_agg(x.ms_id) from dsales.dsales_new_leads_list('all', null, null, 'ZZ ลูกค้า', 50, 0) x) = array[-9102, -9111, -9101, -9104, -9103]::bigint[],
         format('sort order, got %s', (select array_agg(x.ms_id) from dsales.dsales_new_leads_list('all', null, null, 'ZZ ลูกค้า', 50, 0) x));
  select max(x.total_count) into v_n from dsales.dsales_new_leads_list('all', null, null, null, 1, 0) x;
  select * into r from dsales.dsales_new_leads_counts('all', null);
  assert r.total = v_n and r.urgent >= 1 and r.expired >= 1, format('counts match list total %s, got %s/%s/%s', v_n, r.total, r.urgent, r.expired);
  reset role;
  insert into _r values ('all_total', v_n::text);
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 34_new_leads' from _r;
rollback;
