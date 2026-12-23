begin;
-- แท็บ "ลูกค้ารอคำตอบ": ข้อความล่าสุดในห้องเป็นของลูกค้า (20261223120000). Rolled back. ใช้ห้องจริงที่ยังไม่ผูกเบอร์ (อ่านอย่างเดียว)
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; v_l3 uuid; v_l4 uuid; v_wait bigint; v_done bigint; res jsonb; v_ok boolean;
  v_off interval := (select (value #>> '{}')::interval from dsales.dsales_settings where key = 'chat_tz_offset');
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  assert not has_function_privilege('anon', 'dsales.dsales_leads_waiting(uuid)', 'execute'), 'anon cannot call';
  -- ห้องที่ข้อความล่าสุด (ไม่นับระบบ) เป็นของลูกค้าใน 60 วัน / เป็นของแอดมิน — จากข้อความล่าสุด 20,000 แถว
  select t.ms_id into v_wait from (
    select distinct on (ms_id) ms_id, dir, time from (select * from public.iim_messages order by id desc limit 20000) r
    where fmt not in ('system', 'error', 'autoreply') order by ms_id, time desc) t
  where t.dir = 'customer' and (t.time - v_off) > now() - interval '50 days'
    and not exists (select 1 from dsales.dsales_chat_links cl where cl.ms_id = t.ms_id)
    and (select m.dir from public.iim_messages m where m.ms_id = t.ms_id and m.fmt not in ('system', 'error', 'autoreply') order by m.time desc limit 1) = 'customer'
  limit 1;
  select t.ms_id into v_done from (
    select distinct on (ms_id) ms_id, dir, time from (select * from public.iim_messages order by id desc limit 20000) r
    where fmt not in ('system', 'error', 'autoreply') order by ms_id, time desc) t
  where t.dir = 'admin' and not exists (select 1 from dsales.dsales_chat_links cl where cl.ms_id = t.ms_id)
    and (select m.dir from public.iim_messages m where m.ms_id = t.ms_id and m.fmt not in ('system', 'error', 'autoreply') order by m.time desc limit 1) = 'admin'
  limit 1;
  if v_wait is null or v_done is null then raise notice 'skip: no suitable rooms'; return; end if;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status) values
    ('self', 'bebeplay', 'รอตอบ 1', '0899999971', '0899999971', v_s1, v_s1, now(), 'following') returning id into v_l1;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status) values
    ('self', 'bebeplay', 'ตอบแล้ว 2', '0899999972', '0899999972', v_s1, v_s1, now(), 'following') returning id into v_l2;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status) values
    ('self', 'bebeplay', 'ไม่มีห้อง 3', '0899999973', '0899999973', v_s1, v_s1, now(), 'following') returning id into v_l3;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status) values
    ('self', 'bebeplay', 'รอตอบของ S2', '0899999974', '0899999974', v_s2, v_s2, now(), 'new') returning id into v_l4;
  insert into dsales.dsales_chat_links (ms_id, phone_normalized, method, evidence, confidence)
    select v.ms, v.ph, c.method, 'test', c.confidence
    from (values (v_wait, '0899999971'), (v_done, '0899999972')) v(ms, ph), (select method, confidence from dsales.dsales_chat_links limit 1) c;

  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := dsales.dsales_leads_waiting();
  assert res ? v_l1::text, 'customer wrote last = waiting: ' || res::text;
  assert not res ? v_l2::text, 'admin wrote last = not waiting';
  assert not res ? v_l3::text, 'no room = not listed';
  assert res -> v_l1::text ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and res -> v_l1::text ? 'text' and res -> v_l1::text ? 'at', 'row shape: ' || res::text;
  assert (select count(*) from jsonb_object_keys(res)) = 1, 'rep sees own leads only';
  v_ok := false; begin perform dsales.dsales_leads_waiting(v_s2); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot view as another rep';
  reset role;

  -- ห้องเดียวกันผูกกับลีดของ S2 ด้วย: S2 เห็นของตัวเอง · ลีดที่ปิดการขายแล้วไม่นับ
  insert into dsales.dsales_chat_links (ms_id, phone_normalized, method, evidence, confidence)
    select v_done, '0899999974', method, 'test', confidence from dsales.dsales_chat_links limit 1 on conflict do nothing;
  update dsales.dsales_leads set status = 'won', closed_bills = array['TEST-52'] where id = v_l1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  assert not dsales.dsales_leads_waiting() ? v_l1::text, 'won lead is not waiting';
  assert dsales.dsales_leads_waiting(v_s1) = '{}'::jsonb, 'admin view as S1: nothing left';
  reset role;
  update dsales.dsales_leads set status = 'following' where id = v_l1;
  update dsales.dsales_settings set value = '0'::jsonb where key = 'waiting_reply_max_days';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  assert not dsales.dsales_leads_waiting() ? v_l1::text, 'older than the max days = not waiting';
  reset role;
end $$;
rollback;
