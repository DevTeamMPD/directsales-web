begin;
-- แท็บลูกค้าใหม่: ห้อง LINE เก็บ 120 วัน ช่องทางอื่น 30 วันเหมือนเดิม (20261209100000). Rolled back.
-- setting new_lead_max_days_by_channel = {"Line": 120} · ช่องทางที่ไม่อยู่ในนั้นใช้ new_lead_max_days (30)
-- ห้องปลอม ms_id ติดลบ (ทุกห้อง fetched_at = now() → เป็น candidate ของรอบ incremental):
--  -9701 Line ทักเมื่อ 31 วัน, tag Admin_ZZL (ผูก s1)   → เข้า (เกิน 30 แต่ไม่เกิน 120), win none, เงียบ 31 วัน
--  -9702 Line ทักเมื่อ 120 วันพอดี                   → เข้า
--  -9703 Line ทักเมื่อ 120 วันกับอีก 1 วินาที          → ไม่เข้า
--  -9704 Facebook ทักเมื่อ 31 วัน                     → ไม่เข้า (30 วันเดิม)
--  -9705 Instagram ทักเมื่อ 31 วัน                    → ไม่เข้า
--  -9706 TikTok ทักเมื่อ 31 วัน                       → ไม่เข้า
-- แถวที่อยู่ในตารางแล้ว (ห้องไม่ใช่ candidate: fetched_at เก่า ไม่มีข้อความใหม่) — ตรวจขาลบ:
--  -9707 Line 40 วัน   → คงอยู่        -9708 Facebook 40 วัน → ถูกลบ        -9709 Line 125 วัน → ถูกลบ
set local timezone = 'UTC';
create temp table _r (k text, v text) on commit drop;
grant all on _r to authenticated;
do $$
declare
  v_s1 uuid; v_s2 uuid; v_mid bigint; j jsonb; r record; v_n int;
  v_owner_total bigint; v_other_total bigint;
begin
  -- 0) setting + helper
  assert dsales.dsales_setting('new_lead_max_days_by_channel') = '{"Line": 120}'::jsonb,
         format('setting new_lead_max_days_by_channel, got %s', dsales.dsales_setting('new_lead_max_days_by_channel'));
  assert (dsales.dsales_setting('new_lead_max_days') #>> '{}')::int = 30, 'new_lead_max_days stays 30';
  assert dsales.dsales_new_lead_max_days('Line') = 120, 'Line → 120';
  assert dsales.dsales_new_lead_max_days('line') = 120, 'channel match ignores case';
  assert dsales.dsales_new_lead_max_days('Facebook') = 30 and dsales.dsales_new_lead_max_days('Instagram') = 30
         and dsales.dsales_new_lead_max_days('TikTok') = 30 and dsales.dsales_new_lead_max_days('WebChat') = 30, 'other channels → 30';
  assert dsales.dsales_new_lead_max_days(null) = 30, 'null channel → 30';
  assert not has_function_privilege('authenticated', 'dsales.dsales_new_lead_max_days(text)', 'execute'), 'helper is internal (authenticated)';
  assert not has_function_privilege('anon', 'dsales.dsales_new_lead_max_days(text)', 'execute'), 'helper is internal (anon)';
  assert not has_function_privilege('authenticated', 'dsales.dsales_refresh_new_leads()', 'execute'), 'refresh is internal (authenticated)';
  assert not has_function_privilege('anon', 'dsales.dsales_refresh_new_leads()', 'execute'), 'refresh is internal (anon)';
  assert (select p.prosecdef from pg_proc p where p.oid = 'dsales.dsales_refresh_new_leads()'::regprocedure), 'refresh is security definer';
  assert (select 'search_path=dsales, public, pg_temp' = any (p.proconfig) from pg_proc p where p.oid = 'dsales.dsales_refresh_new_leads()'::regprocedure),
         'refresh pins pg_temp last in search_path';

  -- ค่าที่ตั้งผิดรูป → ใช้ค่ากลาง (rollback ทั้งหมด)
  update dsales.dsales_settings set value = '{"Line": "abc"}'::jsonb where key = 'new_lead_max_days_by_channel';
  assert dsales.dsales_new_lead_max_days('Line') = 30, 'non-number → fallback 30';
  update dsales.dsales_settings set value = '{"Line": 100000}'::jsonb where key = 'new_lead_max_days_by_channel';
  assert dsales.dsales_new_lead_max_days('Line') = 30, '> 365 → fallback 30';
  update dsales.dsales_settings set value = '{"Line": 2147483648, "Facebook": 45.5}'::jsonb where key = 'new_lead_max_days_by_channel';
  assert dsales.dsales_new_lead_max_days('Line') = 30, 'integer overflow → fallback 30';
  assert dsales.dsales_new_lead_max_days('Facebook') = 30, 'fraction → fallback 30';
  update dsales.dsales_settings set value = '{"Line": 365, "Facebook": 1, "TikTok": 0}'::jsonb where key = 'new_lead_max_days_by_channel';
  assert dsales.dsales_new_lead_max_days('Line') = 365 and dsales.dsales_new_lead_max_days('Facebook') = 1, 'both limits are inclusive';
  assert dsales.dsales_new_lead_max_days('TikTok') = 30, '< 1 → fallback 30';
  update dsales.dsales_settings set value = '[]'::jsonb where key = 'new_lead_max_days_by_channel';
  assert dsales.dsales_new_lead_max_days('Line') = 30, 'non-object setting → fallback 30';
  update dsales.dsales_settings set value = '{"Line": 120}'::jsonb where key = 'new_lead_max_days_by_channel';

  -- 1) เตรียมห้อง
  select user_id into v_s1 from dsales.dsales_members where role <> 'admin' and active order by created_at limit 1;
  select user_id into v_s2 from dsales.dsales_members where role <> 'admin' and active and user_id <> v_s1 order by created_at limit 1;
  assert v_s1 is not null and v_s2 is not null, 'need 2 active sales members';
  update dsales.dsales_members set jst_tags = jst_tags || array['Admin_ZZL'] where user_id = v_s1;
  insert into dsales.dsales_settings (key, value) values ('new_leads_refreshed_at', to_jsonb(now() - interval '1 minute'))
    on conflict (key) do update set value = excluded.value;
  select coalesce(max(id), 0) into v_mid from public.iim_messages;
  insert into dsales.dsales_settings (key, value) values ('new_leads_last_msg_id', to_jsonb(v_mid))
    on conflict (key) do update set value = excluded.value;

  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9701, 'ZZL ลูกค้า 1', 'Line', 'Bebeplayofficial', '[{"text":"Admin_ZZL","color":"blue"}]', now() - interval '31 days' + interval '7 hours', now()),
    (-9702, 'ZZL ลูกค้า 2', 'Line', 'Bebeplayofficial', '[]', now() - interval '120 days' + interval '7 hours', now()),
    (-9703, 'ZZL ลูกค้า 3', 'Line', 'Bebeplayofficial', '[]', now() - interval '120 days 1 second' + interval '7 hours', now()),
    (-9704, 'ZZL ลูกค้า 4', 'Facebook', 'Bebeplayofficial', '[]', now() - interval '31 days' + interval '7 hours', now()),
    (-9705, 'ZZL ลูกค้า 5', 'Instagram', 'Bebeplayofficial', '[]', now() - interval '31 days' + interval '7 hours', now()),
    (-9706, 'ZZL ลูกค้า 6', 'TikTok', 'Bebeplayofficial', '[]', now() - interval '31 days' + interval '7 hours', now()),
    (-9707, 'ZZL ลูกค้า 7', 'Line', 'Bebeplayofficial', '[]', now() - interval '40 days' + interval '7 hours', now() - interval '40 days'),
    (-9708, 'ZZL ลูกค้า 8', 'Facebook', 'Bebeplayofficial', '[]', now() - interval '40 days' + interval '7 hours', now() - interval '40 days'),
    (-9709, 'ZZL ลูกค้า 9', 'Line', 'Bebeplayofficial', '[]', now() - interval '125 days' + interval '7 hours', now() - interval '125 days');
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-97011, -9701, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'สนใจคอกค่ะ'),
    (-97021, -9702, now() - interval '120 days' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (-97031, -9703, now() - interval '120 days 1 second' + interval '7 hours', 'customer', 'txt', 'เก่ามาก'),
    (-97041, -9704, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'fb'),
    (-97051, -9705, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'ig'),
    (-97061, -9706, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'tiktok');
  insert into dsales.dsales_new_leads (ms_id, channel, page, brand, name, first_customer_at, last_customer_at, last_customer_text) values
    (-9707, 'Line', 'Bebeplayofficial', 'bebeplay', 'ZZL ลูกค้า 7', now() - interval '40 days', now() - interval '40 days', 'x'),
    (-9708, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZL ลูกค้า 8', now() - interval '40 days', now() - interval '40 days', 'x'),
    (-9709, 'Line', 'Bebeplayofficial', 'bebeplay', 'ZZL ลูกค้า 9', now() - interval '125 days', now() - interval '125 days', 'x');

  -- 2) refresh
  j := dsales.dsales_refresh_new_leads();
  insert into _r values ('refresh', j::text);
  assert (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id between -9799 and -9700) = array[-9701, -9702, -9707]::bigint[],
         format('LINE ≤ 120 วันเข้า/คงอยู่ ช่องทางอื่น 30 วัน, got %s',
                (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id between -9799 and -9700));
  select * into r from dsales.dsales_new_leads where ms_id = -9701;
  assert r.owner_id = v_s1 and r.channel = 'Line' and r.last_customer_text = 'สนใจคอกค่ะ', format('-9701 fields, got %s %s %s', r.owner_id, r.channel, r.last_customer_text);
  assert abs(extract(epoch from (now() - interval '31 days') - r.last_customer_at)) < 5, format('-9701 last_customer_at, got %s', r.last_customer_at);
  assert j -> 'max_days' = '{"Line": 120, "TikTok": 30, "WebChat": 30, "Facebook": 30, "Instagram": 30}'::jsonb,
         format('refresh reports per-channel days, got %s', j -> 'max_days');

  -- 3) รอบที่สองไม่มีอะไรเปลี่ยน
  j := dsales.dsales_refresh_new_leads();
  assert (j ->> 'upserted')::int = 0 and (j ->> 'deleted')::int = 0, format('second refresh writes nothing, got %s', j);

  -- 4) เปลี่ยนค่ากลับเป็น 30 → ห้อง LINE เก่าออกในรอบถัดไป (วิธีย้อนกลับแบบไม่แตะโค้ด)
  update dsales.dsales_settings set value = '{}'::jsonb where key = 'new_lead_max_days_by_channel';
  j := dsales.dsales_refresh_new_leads();
  assert not exists (select 1 from dsales.dsales_new_leads where ms_id in (-9701, -9702, -9707)), format('back to 30 days drops old LINE rooms, got %s', j);
  update dsales.dsales_settings set value = '{"Line": 120}'::jsonb where key = 'new_lead_max_days_by_channel';
  update public.iim_sessions set fetched_at = now() where ms_id in (-9701, -9702);
  j := dsales.dsales_refresh_new_leads();
  assert (select count(*) from dsales.dsales_new_leads where ms_id in (-9701, -9702)) = 2, 'rooms come back at 120 days';

  -- 5) เซลล์เห็นในแท็บ (list / counts) + ส่งข้อความห้อง LINE เก่าได้ (ไม่ติด window_closed)
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  select * into r from dsales.dsales_new_leads_list('me', null, null, 'ZZL ลูกค้า 1', 50, 0);
  assert r.ms_id = -9701 and r.win = 'none' and r.hours_left is null and r.silent_days = 31,
         format('LINE 31 วัน: none / เงียบ 31 วัน, got %s %s %s %s', r.ms_id, r.win, r.hours_left, r.silent_days);
  select count(*) into v_n from dsales.dsales_new_leads_list('me', null, null, 'ZZL ลูกค้า', 50, 0);
  assert v_n = 1, format('s1 sees own old LINE room, got %s', v_n);
  j := dsales.dsales_new_lead_send_preview(array[-9701]::bigint[], null, 'สวัสดี {ชื่อ}', null);
  assert j -> 0 ->> 'skip' is null and j -> 0 ->> 'message' = 'สวัสดี ZZL ลูกค้า 1' and j -> 0 ->> 'provider' = 'Line',
         format('old LINE room is sendable, got %s', j);

  -- เทียบยอดก่อนและหลังเอาเจ้าของออกจากห้องทดสอบ เพื่อแยกผลของห้องนี้จากข้อมูลที่มีอยู่
  select total into v_owner_total from dsales.dsales_new_leads_counts('me');
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  select total into v_other_total from dsales.dsales_new_leads_counts('me');
  reset role;
  update dsales.dsales_new_leads set owner_id = null where ms_id = -9701;

  set local role authenticated;
  assert (select total from dsales.dsales_new_leads_counts('me')) = v_other_total, 'old LINE room does not count for another rep';
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  assert (select total from dsales.dsales_new_leads_counts('me')) = v_owner_total - 1, 'old LINE room counts for its owner';
  reset role;
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 37_new_leads_line_120d' from _r;
rollback;
