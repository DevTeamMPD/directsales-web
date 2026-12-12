begin;
-- สถานะดีล (tag hot_/warm_/cold_) บนแท็บลูกค้าใหม่ (20261204110000). Rolled back.
--  -9201 FB tag hot_cfแล้วรอชำระ                 → hot
--  -9202 FB tag cold_ลูกค้าสนใจสินค้า + warm_รอตัดสินใจ → warm (ร้อนกว่าชนะ)
--  -9203 FB tag HOT_รอสินค้าเข้า (ตัวใหญ่)          → hot
--  -9204 FB tag hotdeal (ไม่มี _)                  → ไม่มีสถานะ
--  -9205 FB ไม่มี tag แล้วติด warm_ ทีหลัง           → null แล้วเป็น warm หลัง refresh
create temp table _r (k text, v text) on commit drop;
do $$
declare v_admin uuid; v_ok boolean; r record; j jsonb; v_mid bigint;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  assert v_admin is not null, 'need an admin';
  -- helper
  assert (select stage from dsales.dsales_deal_stage('[{"text":"Admin_X"},{"text":"cold_a"},{"text":"hot_b"}]')) = 'hot', 'hottest wins';
  assert (select stage_tag from dsales.dsales_deal_stage('[{"text":" warm_รอ "}]')) = 'warm_รอ', 'trimmed tag text';
  assert not exists (select 1 from dsales.dsales_deal_stage('[{"text":"hotdeal"},{"text":"cold"}]')), 'needs the underscore';
  assert not exists (select 1 from dsales.dsales_deal_stage('null'::jsonb)), 'non-array tags';

  insert into dsales.dsales_settings (key, value) values ('new_leads_refreshed_at', to_jsonb(now() - interval '1 minute'))
    on conflict (key) do update set value = excluded.value;
  select coalesce(max(id), 0) into v_mid from public.iim_messages;
  insert into dsales.dsales_settings (key, value) values ('new_leads_last_msg_id', to_jsonb(v_mid))
    on conflict (key) do update set value = excluded.value;
  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9201, 'ZZS ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[{"text":"hot_cfแล้วรอชำระ","color":"red"}]', now() + interval '7 hours', now()),
    (-9202, 'ZZS ลูกค้า 2', 'Facebook', 'Bebeplayofficial', '[{"text":"cold_ลูกค้าสนใจสินค้า"},{"text":"warm_รอตัดสินใจ"}]', now() + interval '7 hours', now()),
    (-9203, 'ZZS ลูกค้า 3', 'Facebook', 'Bebeplayofficial', '[{"text":"HOT_รอสินค้าเข้า"}]', now() + interval '7 hours', now()),
    (-9204, 'ZZS ลูกค้า 4', 'Facebook', 'Bebeplayofficial', '[{"text":"hotdeal"}]', now() + interval '7 hours', now()),
    (-9205, 'ZZS ลูกค้า 5', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now());
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-92011, -9201, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'โอนพรุ่งนี้'),
    (-92021, -9202, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ขอคิดก่อน'),
    (-92031, -9203, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ของเข้าเมื่อไหร่'),
    (-92041, -9204, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'สอบถาม'),
    (-92051, -9205, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'สวัสดีค่ะ');

  j := dsales.dsales_refresh_new_leads();
  insert into _r values ('refresh1', j::text);
  assert (select array_agg(coalesce(stage, '-') || ':' || coalesce(stage_tag, '-') order by ms_id desc) from dsales.dsales_new_leads where ms_id between -9205 and -9201)
         = array['hot:hot_cfแล้วรอชำระ', 'warm:warm_รอตัดสินใจ', 'hot:HOT_รอสินค้าเข้า', '-:-', '-:-'],
         format('stages, got %s', (select array_agg(coalesce(stage, '-') || ':' || coalesce(stage_tag, '-') order by ms_id desc)
                                   from dsales.dsales_new_leads where ms_id between -9205 and -9201));

  -- ติด tag ทีหลัง → refresh อัปเดต stage
  update public.iim_sessions set tags = '[{"text":"warm_ลูกค้ารอตัดสินใจ"}]', fetched_at = now() where ms_id = -9205;
  j := dsales.dsales_refresh_new_leads();
  assert (select stage from dsales.dsales_new_leads where ms_id = -9205) = 'warm', 'stage follows the room tag';
  j := dsales.dsales_refresh_new_leads();
  assert (j ->> 'upserted')::int = 0, format('unchanged rooms are not rewritten, got %s', j);

  -- RPC
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select array_agg(x.ms_id order by x.ms_id desc) from dsales.dsales_new_leads_list('all', null, null, 'ZZS ลูกค้า', 50, 0, 'hot') x)
         = array[-9201, -9203]::bigint[], 'p_stage hot';
  assert (select array_agg(x.ms_id) from dsales.dsales_new_leads_list('all', null, null, 'ZZS ลูกค้า', 50, 0, 'none') x) = array[-9204]::bigint[], 'p_stage none';
  assert (select count(*) from dsales.dsales_new_leads_list('all', null, null, 'ZZS ลูกค้า', 50, 0, 'WARM')) = 2, 'p_stage is case-insensitive';
  assert (select count(*) from dsales.dsales_new_leads_list('all', null, null, 'ZZS ลูกค้า', 50, 0)) = 5, 'old 6-argument call still works';
  select * into r from dsales.dsales_new_leads_list('all', null, null, 'ZZS ลูกค้า 1', 50, 0) x;
  assert r.stage = 'hot' and r.stage_tag = 'hot_cfแล้วรอชำระ' and r.win = 'open', format('row fields, got %s %s %s', r.stage, r.stage_tag, r.win);
  v_ok := false;
  begin perform dsales.dsales_new_leads_list('all', null, null, null, 1, 0, 'lukewarm'); exception when others then v_ok := sqlerrm = 'invalid_stage'; end;
  assert v_ok, 'invalid_stage';
  select * into r from dsales.dsales_new_leads_counts('all', null);
  assert r.hot >= 2, format('counts.hot, got %s', r.hot);
  assert r.hot = (select max(x.total_count) from dsales.dsales_new_leads_list('all', null, null, null, 1, 0, 'hot') x), 'counts.hot = list total for hot';
  v_ok := false;
  begin perform dsales.dsales_deal_stage('[]'::jsonb); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'helper not callable by authenticated';
  reset role;
  insert into _r values ('hot_total', r.hot::text);
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 35_new_leads_stage' from _r;
rollback;
