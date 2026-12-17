begin;
-- ติดตามลูกค้าใหม่ (20261204120000). Rolled back.
-- ห้องปลอม ms_id ติดลบ (เจ้าของ = s1 เว้นแต่ระบุ) · เวลา = ข้อความล่าสุดของลูกค้า
--  -9301 FB 2 ชม. โฆษณา 'VDO ทดสอบ'          -9302 FB 3 วัน (เลยกรอบส่ง 24 ชม. ที่ test ตั้งเอง)     -9303 LINE ไม่มีชื่อ 10 วัน
--  -9304 FB 2 ชม. ของ s2                      -9305 FB 2 ชม. ไม่มีเจ้าของ            -9306 FB 2 ชม. (จะปิดการขาย)
--  -9307 LINE Host Tail 5 วัน                 -9308 FB 1 วัน ไม่มีห้องใน iim          -9309 FB 8 วัน (หลุดกรอบ → ไม่สนใจ)
--  -9310 FB 2 ชม. ไม่มีเจ้าของ (หัวหน้าส่ง)    -9399 ไม่อยู่ในลูกค้าใหม่
-- งานลูกค้าใหม่ห้ามเพิ่มแถว dsales_interactions / dsales_leads (ค่าคอม Direct Sale) · ส่วนท้ายตรวจว่า Direct Sale ยังเหมือนเดิม
create temp table _r (k text, v text) on commit drop;
grant all on _r to authenticated;
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_tpl uuid; v_max int; v_admin_name text;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_err text; j jsonb; c jsonb; v_ids bigint[]; v_n bigint; r record; i int;
  v_b1 uuid; v_b2 uuid; v_q uuid; v_lead uuid; v_dsb uuid; v_dsq uuid; v_b3 uuid; v_phones text[]; v_msgs text[]; v_follow jsonb; v_logs bigint;
begin
  -- 0) โครงสร้าง + สิทธิ์
  assert to_regclass('dsales.dsales_new_lead_follow') is not null, 'dsales_new_lead_follow missing';
  assert to_regclass('dsales.dsales_new_lead_logs') is not null, 'dsales_new_lead_logs missing';
  assert not has_table_privilege('authenticated', 'dsales.dsales_new_lead_follow', 'select'), 'follow table must stay internal';
  assert not has_table_privilege('authenticated', 'dsales.dsales_new_lead_logs', 'select'), 'log table must stay internal';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_log(bigint,text,text,text,text,date,text,text[],numeric,date,uuid)', 'execute'), 'log rpc granted';
  assert not has_function_privilege('anon', 'dsales.dsales_new_lead_log(bigint,text,text,text,text,date,text,text[],numeric,date,uuid)', 'execute'), 'log rpc not for anon';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_history(bigint)', 'execute'), 'history rpc granted';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_send_preview(bigint[],uuid,text,uuid)', 'execute'), 'preview rpc granted';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_send(bigint[],uuid,text,uuid)', 'execute'), 'send rpc granted';
  assert not has_function_privilege('authenticated', 'dsales.dsales_new_lead_send_plan(bigint[],uuid,text,uuid,boolean)', 'execute'), 'send plan is internal';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_leads_list(text,text,text,text,integer,integer,text,text,text)', 'execute'), 'list (9 args, p_category 20261215100000) granted';
  assert (dsales.dsales_setting('new_lead_send_window_hours') #>> '{}')::int = 168, 'new_lead_send_window_hours = 168 (7 วัน, 20261204130000)';

  -- 1) ผู้ใช้ + คิวสะอาด + settings (ทั้งหมด rollback)
  select user_id, display_name into v_admin, v_admin_name from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  assert v_admin is not null and v_s1 is not null and v_s2 is not null, 'need 1 admin + 2 spare auth users';
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'ZZ S1', true), (v_s2, 'sales', 'ZZ S2', true);
  update dsales.dsales_outreach_queue set status = 'cancelled' where status in ('queued', 'sending');
  update dsales.dsales_outreach_queue set sent_at = now() - interval '1 day' where sent_at > now() - interval '1 day';
  insert into dsales.dsales_settings (key, value) values
    ('worker_interval_seconds', '0'::jsonb), ('line_monthly_cap', '0'::jsonb), ('outreach_test_mode', 'true'::jsonb),
    ('outreach_test_ms_ids', '[999]'::jsonb), ('worker_primary', '""'::jsonb), ('worker_user_ids', jsonb_build_array(v_admin::text)),
    ('new_lead_send_window_hours', '24'::jsonb), ('new_lead_window_days', '7'::jsonb), ('new_lead_urgent_days', '2'::jsonb),
    ('new_lead_window_channels', '["Facebook", "Instagram"]'::jsonb)
  on conflict (key) do update set value = excluded.value;
  v_max := coalesce((dsales.dsales_setting('outreach_max_batch') #>> '{}')::int, 50);
  insert into dsales.dsales_templates (brand, name, body, created_by)
    values ('bebeplay', 'ZZ nl', 'สวัสดี {ชื่อ} จาก {ร้าน} โฆษณา {โฆษณา} สินค้า[{สินค้าล่าสุด}]', v_admin) returning id into v_tpl;
  -- Direct Sale ใช้ template เดียวกันได้: {โฆษณา} = ค่าว่าง (เบอร์ในถังที่มีห้อง Bebeplay แบบ 08d)
  select array_agg(phone_normalized) into v_phones from (
    select distinct l.phone_normalized
    from dsales.dsales_chat_links l join public.iim_sessions s on s.ms_id = l.ms_id
    join dsales.dsales_customer_base b on b.phone_normalized = l.phone_normalized
    where s.page in ('Bebeplayofficial', 'SH_bebeplay', 'LA_bebeplay') and b.owner_id is null
      and not exists (select 1 from dsales.dsales_leads x where x.phone_normalized = l.phone_normalized)
      and not exists (select 1 from dsales.dsales_excluded_customers(l.phone_normalized))
    limit 10) t;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true); -- สินค้าล่าสุดเรียก dsales_uid()
  select array_agg(p.message) into v_msgs from dsales.dsales_outreach_plan(v_phones, v_tpl, v_s1) p where p.message is not null;
  assert cardinality(v_msgs) > 0, format('Direct Sale plan needs a sendable pool phone, got %s', v_phones);
  assert not exists (select 1 from unnest(v_msgs) m where position('{โฆษณา}' in m) > 0), format('Direct Sale plan blanks {โฆษณา}, got %s', v_msgs);
  assert not exists (select 1 from unnest(v_msgs) m where position('โฆษณา  สินค้า[' in m) = 0), format('{โฆษณา} → empty string, got %s', v_msgs);

  -- 2) ห้องปลอม
  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9301, 'ZZF ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9302, 'ZZF ลูกค้า 2', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9303, null, 'Line', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9304, 'ZZF ลูกค้า 4', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9305, 'ZZF ลูกค้า 5', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9306, 'ZZF ลูกค้า 6', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9307, 'ZZF ลูกค้า 7', 'Line', 'Host Tail', '[]', now() + interval '7 hours', now()),
    (-9309, 'ZZF ลูกค้า 9', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9310, 'ZZF ลูกค้า 10', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now());
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-93011, -9301, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'สนใจค่ะ'),
    (-93021, -9302, now() - interval '3 days' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (-93031, -9303, now() - interval '10 days' + interval '7 hours', 'customer', 'txt', 'สอบถามค่ะ'),
    (-93041, -9304, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'ขอรูป'),
    (-93051, -9305, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'มีหน้าร้านไหม'),
    (-93061, -9306, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'โอนแล้วค่ะ'),
    (-93071, -9307, now() - interval '5 days' + interval '7 hours', 'customer', 'txt', 'คอกแมว'),
    (-93091, -9309, now() - interval '8 days' + interval '7 hours', 'customer', 'txt', 'ขอดูสีเทา'),
    (-93101, -9310, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'ส่งต่างจังหวัดไหม');
  insert into dsales.dsales_new_leads (ms_id, channel, page, brand, name, owner_tag, owner_id, first_customer_at, last_customer_at,
                                       last_customer_text, ad_title) values
    (-9301, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 1', 'Admin_ZZ1', v_s1, now() - interval '2 hours', now() - interval '2 hours', 'สนใจค่ะ', 'VDO ทดสอบ'),
    (-9302, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 2', 'Admin_ZZ1', v_s1, now() - interval '3 days', now() - interval '3 days', 'ราคาเท่าไหร่', null),
    (-9303, 'Line', 'Bebeplayofficial', 'bebeplay', null, 'Admin_ZZ1', v_s1, now() - interval '10 days', now() - interval '10 days', 'สอบถามค่ะ', null),
    (-9304, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 4', 'Admin_ZZ2', v_s2, now() - interval '2 hours', now() - interval '2 hours', 'ขอรูป', null),
    (-9305, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 5', null, null, now() - interval '2 hours', now() - interval '2 hours', 'มีหน้าร้านไหม', null),
    (-9306, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 6', 'Admin_ZZ1', v_s1, now() - interval '2 hours', now() - interval '2 hours', 'โอนแล้วค่ะ', null),
    (-9307, 'Line', 'Host Tail', 'hosttail', 'ZZF ลูกค้า 7', 'Admin_ZZ1', v_s1, now() - interval '5 days', now() - interval '5 days', 'คอกแมว', null),
    (-9308, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 8', 'Admin_ZZ1', v_s1, now() - interval '1 day', now() - interval '1 day', 'ขอราคา', null),
    (-9309, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 9', 'Admin_ZZ1', v_s1, now() - interval '8 days', now() - interval '8 days', 'ขอดูสีเทา', null),
    (-9310, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 10', null, null, now() - interval '2 hours', now() - interval '2 hours', 'ส่งต่างจังหวัดไหม', null);

  set local role authenticated;

  -- 3) preview ของ s1: เหตุผลข้ามทุกแบบ + แทนค่าตัวแปร
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send_preview(array[-9301, -9302, -9303, -9304, -9305, -9307, -9308, -9399]::bigint[], v_tpl, null, null);
  assert (select jsonb_object_agg(x ->> 'ms_id', coalesce(x ->> 'skip', 'ok')) from jsonb_array_elements(j) x)
         = '{"-9301": "ok", "-9302": "window_closed", "-9303": "ok", "-9304": "not_owner", "-9305": "not_owner",
             "-9307": "wrong_brand", "-9308": "no_room", "-9399": "not_owner"}'::jsonb, format('s1 preview skips (not_found → not_owner for sales), got %s', j);
  assert (select array_agg((e.v ->> 'ms_id')::bigint order by e.n) from jsonb_array_elements(j) with ordinality e(v, n) where e.n <= 2) = array[-9303, -9301]::bigint[],
         format('sendable rooms first (ms_id order), got %s', j);
  select x into c from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9301';
  assert c ->> 'message' = 'สวัสดี ZZF ลูกค้า 1 จาก Bebeplayofficial โฆษณา VDO ทดสอบ สินค้า[]', format('-9301 message, got %s', c);
  assert c ->> 'provider' = 'Facebook' and c ->> 'chat_name' = 'ZZF ลูกค้า 1' and c ->> 'page' = 'Bebeplayofficial' and c ->> 'brand' = 'bebeplay',
         format('-9301 room fields, got %s', c);
  assert (select x ->> 'message' from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9303') = 'สวัสดี  จาก Bebeplayofficial โฆษณา  สินค้า[]',
         format('-9303 (no name, no ad) message, got %s', j);
  assert not exists (select 1 from jsonb_array_elements(j) x where x ->> 'skip' is not null and x ->> 'message' is not null), 'skipped rooms have no message';
  -- ห้องของคนอื่น / ไม่มีในรายการ: คืนแค่ ms_id + skip (ไม่เผยชื่อ/เพจ/ช่องทางของห้องเซลล์อื่น)
  select x into c from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9304';
  assert c ->> 'name' is null and c ->> 'page' is null and c ->> 'brand' is null and c ->> 'provider' is null and c ->> 'chat_name' is null,
         format('-9304 (s2 room) hides room fields, got %s', c);
  select x into c from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9305';
  assert c ->> 'name' is null and c ->> 'page' is null, format('-9305 (no owner) hides room fields, got %s', c);
  -- ข้อความพิมพ์เอง: ไม่ตรวจแบรนด์ แทนค่าตัวแปรชุดเดียวกัน
  j := dsales.dsales_new_lead_send_preview(array[-9307]::bigint[], null, 'ทดสอบ {ชื่อ}', null);
  assert j -> 0 ->> 'skip' is null and j -> 0 ->> 'message' = 'ทดสอบ ZZF ลูกค้า 7', format('free text skips the brand check, got %s', j);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, '   ', null); exception when others then v_err := sqlerrm; end;
  assert v_err = 'message_required', format('no template + blank text, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], gen_random_uuid(), null, null); exception when others then v_err := sqlerrm; end;
  assert v_err = 'template_not_found', format('unknown template, got %s', v_err);
  v_err := null;
  begin perform dsales.dsales_new_lead_send_preview(array(select (-100000 - g)::bigint from generate_series(1, v_max + 1) g), null, 'x', null);
  exception when others then v_err := sqlerrm; end;
  assert v_err = 'batch_too_large', format('more than outreach_max_batch, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, 'x', v_s2); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('sales cannot send for someone else, got %s', v_err);

  -- 4) บันทึกของ s1: กติกา + สิทธิ์
  j := dsales.dsales_new_lead_log(-9301, 'chat', 'ตอบกลับแล้ว', 'ถามราคา', 'following');
  assert j ->> 'status' = 'following' and (j ->> 'last_rep_id')::uuid = v_s1 and j ->> 'last_contact_at' is not null, format('own room log, got %s', j);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9304, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('s1 on s2 room, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9305, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('sales on a room without owner, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9399, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'not_found', format('room not in new leads, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9301, 'sms', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_type', format('type, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9301, 'chat', 'x', null, 'done'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_status', format('status, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9303, 'call', 'คุยแล้ว', null, 'callback'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'callback_required', format('callback needs a date, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9302, 'chat', 'x', '  ', 'lost'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'note_required', format('lost needs a note, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9306, 'chat', 'x', null, 'won', p_amount => -1); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_amount', format('negative amount, got %s', v_err);
  j := dsales.dsales_new_lead_log(-9306, 'call', 'คุยแล้ว', 'โอนแล้ว', 'won', p_bills => array['B-1', ' '], p_amount => 990, p_closed_at => date '2026-12-01');
  assert j ->> 'status' = 'won' and j -> 'closed_bills' = '["B-1"]'::jsonb and (j ->> 'closed_amount')::numeric = 990 and j ->> 'closed_at' = '2026-12-01',
         format('won keeps bills/amount/date, got %s', j);
  perform dsales.dsales_new_lead_log(-9302, 'chat', 'อ่านแล้วไม่ตอบ', 'ไม่สนใจแล้ว', 'lost');
  perform dsales.dsales_new_lead_log(-9309, 'chat', 'ตอบกลับแล้ว', 'ซื้อที่อื่น', 'lost');
  j := dsales.dsales_new_lead_log(-9303, 'call', 'คุยแล้ว', null, 'callback', p_callback => v_today, p_interest => ' คอก Homie ');
  assert (j ->> 'callback_date')::date = v_today and j ->> 'interest' = 'คอก Homie', format('callback today + interest, got %s', j);

  -- 5) หัวหน้า: ห้องของเซลล์ (rep = เจ้าของ), ห้องไม่มีเจ้าของ (rep = ตัวเอง), view-as
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform dsales.dsales_new_lead_log(-9301, 'call', 'คุยแล้ว', 'หัวหน้าโทรตาม', 'following');
  perform dsales.dsales_new_lead_log(-9305, 'chat', 'ตอบกลับแล้ว', null, 'following');
  perform dsales.dsales_new_lead_log(-9307, 'chat', 'ตอบกลับแล้ว', 'ในนาม s1', 'following', p_for => v_s1);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9304, 'chat', 'x', null, 'following', p_for => v_s1); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('view-as s1 on s2 room, got %s', v_err);
  reset role;
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9301 order by created_at desc limit 1;
  assert r.rep_id = v_s1 and r.logged_by = v_admin, format('admin on s1 room: rep s1, logged_by admin, got %s', r);
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9305;
  assert r.rep_id = v_admin and r.logged_by is null, format('room without owner: rep admin, got %s', r);
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9307;
  assert r.rep_id = v_s1 and r.logged_by = v_admin, format('view-as: rep s1, logged_by admin, got %s', r);
  select rep_id, logged_by, type, status_after, note into r from dsales.dsales_new_lead_logs where ms_id = -9306;
  assert r.rep_id = v_s1 and r.logged_by is null and r.type = 'call' and r.status_after = 'won' and r.note = 'โอนแล้ว', format('s1 own log, got %s', r);
  assert (select due from dsales.dsales_new_lead_logs where ms_id = -9303) = v_today, 'callback log keeps the due date';
  assert (select note from dsales.dsales_new_lead_logs where ms_id = -9303) is null, 'empty note stays null';

  -- 6) รายการ/ตัวกรอง/จำนวนของ s1
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  -- บันทึก won ซ้ำโดยไม่ส่งวันที่/บิล/ยอด: คงค่าเดิม (ไม่รีเซ็ตวันที่ปิดเป็นวันนี้)
  j := dsales.dsales_new_lead_log(-9306, 'chat', 'ส่งของแล้ว', null, 'won');
  assert j ->> 'closed_at' = '2026-12-01' and j -> 'closed_bills' = '["B-1"]'::jsonb and (j ->> 'closed_amount')::numeric = 990,
         format('re-log won keeps closed_at/bills/amount, got %s', j);
  select array_agg(l.ms_id order by l.ordinality) into v_ids
    from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) with ordinality l where l.ms_id between -9399 and -9301;
  assert v_ids = array[-9308, -9301, -9303, -9307, -9309, -9302]::bigint[],
         format('won gone; clock rooms → none → lost (latest contact first), got %s', v_ids);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9301;
  assert r.follow_status = 'following' and r.last_rep_name = 'ZZ S1' and r.last_contact_at is not null and not r.queued,
         format('-9301 follow fields, got %s', r);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9303;
  assert r.follow_status = 'callback' and r.callback_date = v_today and r.interest = 'คอก Homie', format('-9303 follow fields, got %s', r);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9308;
  assert r.follow_status = 'new' and r.last_contact_at is null and r.last_rep_name is null, format('-9308 no log = new, got %s', r);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'todo') with ordinality l;
  assert v_ids = array[-9308]::bigint[], format('todo, got %s', v_ids);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'TODAY') with ordinality l;
  assert v_ids = array[-9303]::bigint[], format('today (case-insensitive), got %s', v_ids);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'closed') with ordinality l;
  assert v_ids = array[-9309, -9302]::bigint[], format('closed, got %s', v_ids);
  assert not exists (select 1 from dsales.dsales_new_leads_list('me', null, 'expired')), 'clock chip skips lost rooms (-9309 is lost)';
  v_err := null; begin perform dsales.dsales_new_leads_list('me', p_follow => 'x'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_follow', format('p_follow, got %s', v_err);
  select * into r from dsales.dsales_new_leads_counts('me', null);
  assert (r.total, r.urgent, r.expired, r.hot, r.todo, r.today) = (6::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint, 1::bigint),
         format('s1 counts, got %s', r);
  select max(l.total_count) into v_n from dsales.dsales_new_leads_list('me', null, null, null, 1, 0) l;
  assert v_n = 6, format('total_count, got %s', v_n);

  -- 7) ประวัติ: ใหม่สุดก่อน + ชื่อผู้บันทึกแทน · เซลล์อื่นอ่านไม่ได้
  select array_agg(h.result order by h.ordinality) as results, (array_agg(h.logged_by_name order by h.ordinality))[1] as first_by,
         (array_agg(h.logged_by order by h.ordinality))[2] as second_by, (array_agg(h.rep_name order by h.ordinality))[2] as second_rep
    into r from dsales.dsales_new_lead_history(-9301) with ordinality h;
  assert r.results = array['คุยแล้ว', 'ตอบกลับแล้ว'] and r.first_by = v_admin_name and r.second_by is null and r.second_rep = 'ZZ S1',
         format('history -9301 newest first, got %s', r);
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_err := null; begin perform dsales.dsales_new_lead_history(-9301); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('s2 reads s1 history, got %s', v_err);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select count(*) from dsales.dsales_new_lead_history(-9301)) = 2, 'admin reads every room';
  j := dsales.dsales_new_lead_send_preview(array[-9304, -9305]::bigint[], null, 'x', null);
  assert (select count(*) from jsonb_array_elements(j) x where x ->> 'skip' is null) = 2, format('admin may send to any room, got %s', j);
  j := dsales.dsales_new_lead_send_preview(array[-9304]::bigint[], null, 'x', v_s1);
  assert j -> 0 ->> 'skip' = 'not_owner', format('admin view-as s1 on s2 room, got %s', j);

  -- 8) ส่งในโหมดทดสอบ: คิว kind new_lead ไม่มีเบอร์ · claim ไม่พังเมื่อไม่มีชื่อ/เบอร์ · ไม่เขียน log
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9303]::bigint[], null, 'ทดสอบ {ชื่อ}ค่ะ', null);
  assert (j ->> 'queued')::int = 1 and j -> 'skipped' = '[]'::jsonb and j ->> 'batch_id' is not null, format('test-mode send, got %s', j);
  v_b1 := (j ->> 'batch_id')::uuid;
  j := dsales.dsales_new_lead_send_preview(array[-9303]::bigint[], null, 'x', null);
  assert j -> 0 ->> 'skip' = 'already_queued', format('queued room, got %s', j);
  reset role;
  select * into r from dsales.dsales_outreach_queue where batch_id = v_b1;
  assert r.kind = 'new_lead' and r.phone_normalized is null and r.lead_id is null and r.ms_id = -9303 and r.chat_name is null
         and r.provider = 'Line' and r.message_text = 'ทดสอบ ค่ะ' and r.requested_by = v_s1 and r.status = 'queued', format('queue row, got %s', r);
  v_q := r.id;
  select * into r from dsales.dsales_outreach_batches where id = v_b1;
  assert r.kind = 'new_lead' and r.template_id is null and r.brand is null and r.total = 1 and r.requested_by = v_s1, format('batch row, got %s', r);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'id')::uuid = v_q and (c ->> 'test_redirect')::boolean and (c ->> 'target_ms_id')::bigint = 999, format('claim test mode, got %s', c);
  assert c ->> 'message' = '[ทดสอบ → ห้อง -9303] ทดสอบ ค่ะ', format('prefix falls back to the room id, got %s', c ->> 'message');
  perform dsales.dsales_worker_report(v_q, 'sent', null, 'jst-t1');
  reset role;
  assert not exists (select 1 from dsales.dsales_new_lead_logs where outreach_id = v_q), 'test mode writes no new-lead log';
  assert (select status from dsales.dsales_new_lead_follow where ms_id = -9303) = 'callback', 'test mode keeps the follow status';

  -- 9) ส่งจริง: window_closed / closed · กรอบตาม setting · หัวหน้าส่งห้องไม่มีเจ้าของ
  update dsales.dsales_settings set value = 'false'::jsonb where key = 'outreach_test_mode';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9301, -9302, -9306]::bigint[], v_tpl, null, null);
  assert (j ->> 'queued')::int = 1 and j -> 'skipped' = '[{"ms_id": -9306, "reason": "closed"}, {"ms_id": -9302, "reason": "window_closed"}]'::jsonb,
         format('send skips, got %s', j);
  v_b2 := (j ->> 'batch_id')::uuid;
  j := dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, 'x', null);
  assert j -> 0 ->> 'skip' = 'already_queued', format('-9301 already queued, got %s', j);
  reset role;
  select * into r from dsales.dsales_outreach_batches where id = v_b2;
  assert r.kind = 'new_lead' and r.template_id = v_tpl and r.brand = 'bebeplay' and r.total = 1 and jsonb_array_length(r.skipped) = 2,
         format('template batch, got %s', r);
  update dsales.dsales_settings set value = '168'::jsonb where key = 'new_lead_send_window_hours';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send_preview(array[-9302]::bigint[], v_tpl, null, null);
  assert j -> 0 ->> 'skip' is null, format('window follows new_lead_send_window_hours (168 h → 3-day room ok), got %s', j);
  reset role;
  update dsales.dsales_settings set value = '24'::jsonb where key = 'new_lead_send_window_hours';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9310]::bigint[], null, 'สวัสดีค่ะ {ชื่อ}', null);
  assert (j ->> 'queued')::int = 1, format('admin sends to a room without owner, got %s', j);
  -- หัวหน้า view-as s1 ส่งห้องของ s1: คิว requested_by = หัวหน้า (แบบ dsales_enqueue_outreach)
  j := dsales.dsales_new_lead_send(array[-9303]::bigint[], null, 'ในนาม s1 {ชื่อ}', v_s1);
  assert (j ->> 'queued')::int = 1, format('admin view-as send, got %s', j);
  v_b3 := (j ->> 'batch_id')::uuid;
  reset role;
  assert (select requested_by from dsales.dsales_outreach_queue where batch_id = v_b3) = v_admin, 'view-as queue row: requested_by = admin';
  assert (select requested_by from dsales.dsales_outreach_batches where id = v_b3) = v_admin, 'view-as batch: requested_by = admin';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- 10) worker ส่งจริง 3 รายการ (ลำดับไม่ตายตัว) → log + follow ของลูกค้าใหม่ ไม่มี interactions
  for i in 1..3 loop
    c := dsales.dsales_worker_claim('zz-w');
    assert c is not null and not (c ->> 'test_redirect')::boolean and (c ->> 'target_ms_id')::bigint = (c ->> 'ms_id')::bigint
           and (c ->> 'ms_id')::bigint in (-9301, -9310, -9303), format('claim %s, got %s', i, c);
    perform dsales.dsales_worker_report((c ->> 'id')::uuid, 'sent', null, 'jst-nl-' || i);
  end loop;
  assert dsales.dsales_worker_claim('zz-w') is null, 'nothing else queued';
  reset role;
  select * into r from dsales.dsales_new_lead_logs where ms_id = -9301 and outreach_id is not null;
  assert r.type = 'chat' and r.result = 'ส่งข้อความแล้ว' and r.note = 'สวัสดี ZZF ลูกค้า 1 จาก Bebeplayofficial โฆษณา VDO ทดสอบ สินค้า[]'
         and r.rep_id = v_s1 and r.logged_by is null and r.status_after = 'following', format('worker log -9301, got %s', r);
  select * into r from dsales.dsales_new_lead_follow where ms_id = -9310;
  assert r.status = 'following' and r.last_rep_id = v_admin and r.last_contact_at is not null, format('-9310 new → following, got %s', r);
  select * into r from dsales.dsales_new_lead_logs where ms_id = -9310;
  assert r.rep_id = v_admin and r.logged_by is null and r.outreach_id is not null, format('worker log -9310, got %s', r);
  select g.* into r from dsales.dsales_new_lead_logs g join dsales.dsales_outreach_queue q on q.id = g.outreach_id where q.batch_id = v_b3;
  assert r.ms_id = -9303 and r.rep_id = v_s1 and r.logged_by = v_admin and r.status_after = 'callback',
         format('view-as worker log: rep s1, logged_by admin, callback kept, got %s', r);
  assert not exists (select 1 from dsales.dsales_interactions i join dsales.dsales_outreach_queue q on q.id = i.outreach_id where q.kind = 'new_lead'),
         'new-lead sends never write dsales_interactions';
  assert (select count(*) from dsales.dsales_interactions where created_at = now()) = 0, 'no dsales_interactions row from this work';
  assert (select count(*) from dsales.dsales_leads where created_at = now()) = 0, 'no dsales_leads row from this work';

  -- 10b) worker รายงาน requeue / failed บนแถว new_lead: ไม่เขียน log ไม่แตะ follow
  select to_jsonb(f) into v_follow from dsales.dsales_new_lead_follow f where f.ms_id = -9301;
  select count(*) into v_logs from dsales.dsales_new_lead_logs where ms_id = -9301;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9301]::bigint[], null, 'ตามอีกครั้งค่ะ', null);
  assert (j ->> 'queued')::int = 1, format('resend -9301, got %s', j);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'ms_id')::bigint = -9301, format('claim resend, got %s', c);
  v_q := (c ->> 'id')::uuid;
  perform dsales.dsales_worker_report(v_q, 'requeue', 'zz retry', null);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'id')::uuid = v_q, format('requeued row claimed again, got %s', c);
  perform dsales.dsales_worker_report(v_q, 'failed', 'zz fail', null);
  reset role;
  assert (select status from dsales.dsales_outreach_queue where id = v_q) = 'failed', 'row failed';
  assert not exists (select 1 from dsales.dsales_new_lead_logs where outreach_id = v_q), 'requeue/failed write no new-lead log';
  assert (select count(*) from dsales.dsales_new_lead_logs where ms_id = -9301) = v_logs, 'no extra -9301 log';
  assert (select to_jsonb(f) from dsales.dsales_new_lead_follow f where f.ms_id = -9301) = v_follow, 'requeue/failed leave follow unchanged';

  -- 11) Direct Sale เดิม: แถว customer → interaction + ลีด following เหมือนเดิม, ไม่มี log ลูกค้าใหม่
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, created_by)
    values ('self', 'bebeplay', 'ZZ DS', '0899999361', '0899999361', v_s1, v_s1, now(), v_s1) returning id into v_lead;
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand) values (v_s1, v_tpl, 'bebeplay') returning id into v_dsb;
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, provider, chat_name, message_text, requested_by)
    values (v_dsb, v_lead, '0899999361', 555, 'Line', 'ZZ DS', 'ds-1', v_s1) returning id into v_dsq;
  assert (select kind from dsales.dsales_outreach_queue where id = v_dsq) = 'customer'
     and (select kind from dsales.dsales_outreach_batches where id = v_dsb) = 'customer', 'old inserts default to kind customer';
  v_err := null;
  begin insert into dsales.dsales_outreach_queue (batch_id, phone_normalized, ms_id, message_text, requested_by) values (v_dsb, null, 556, 'x', v_s1);
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'customer row needs a phone';
  v_err := null;
  begin insert into dsales.dsales_outreach_queue (batch_id, kind, lead_id, ms_id, message_text, requested_by) values (v_dsb, 'new_lead', v_lead, 557, 'x', v_s1);
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'new_lead row has no lead';
  v_err := null;
  begin insert into dsales.dsales_outreach_batches (requested_by, template_id, brand) values (v_s1, null, 'bebeplay');
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'customer batch needs a template';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'id')::uuid = v_dsq and c ->> 'message' = 'ds-1', format('Direct Sale claim, got %s', c);
  perform dsales.dsales_worker_report(v_dsq, 'sent', null, 'jst-ds');
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_outreach_batches_mine(100, 0);
  assert exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid = v_dsb), 'Direct Sale batch listed on /outreach';
  assert not exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid in (v_b1, v_b2)), 'new-lead batches stay off /outreach';
  reset role;
  select * into r from dsales.dsales_interactions where outreach_id = v_dsq;
  assert r.lead_id = v_lead and r.type = 'chat' and r.result = 'ส่งข้อความผ่าน worker' and r.rep_id = v_s1, format('Direct Sale interaction, got %s', r);
  assert (select status from dsales.dsales_leads where id = v_lead) = 'following', 'Direct Sale lead new → following';
  assert not exists (select 1 from dsales.dsales_new_lead_logs where outreach_id = v_dsq), 'Direct Sale send writes no new-lead log';

  -- 12) หัวหน้า ทั้งทีม: counts = total ของ list · ห้องปิดการขายไม่อยู่ในรายการ
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select max(l.total_count) into v_n from dsales.dsales_new_leads_list('all', null, null, null, 1, 0) l;
  assert (select x.total from dsales.dsales_new_leads_counts('all', null) x) = v_n, format('all: counts.total = list total %s', v_n);
  assert not exists (select 1 from dsales.dsales_new_leads_list('all', null, null, 'ZZF ลูกค้า', 200, 0) l where l.ms_id = -9306), 'won room is gone';
  assert exists (select 1 from dsales.dsales_new_leads_list('all', null, null, 'ZZF ลูกค้า', 200, 0) l where l.ms_id = -9310 and l.follow_status = 'following'),
         'admin-sent room is following';
  reset role;
  insert into _r values ('all_total', v_n::text), ('s1_order', '-9308,-9301,-9303,-9307,-9309,-9302');
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 36_new_lead_follow' from _r;
rollback;
