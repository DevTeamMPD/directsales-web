-- dsales: แท็บ "ลูกค้าใหม่" เก็บห้อง LINE ของ Direct Sale 120 วัน (ช่องทางอื่น 30 วัน) — APP-464, PO ตัดสิน 2026-12-09
-- เหตุผล: ห้อง LINE ที่ลูกค้าถามซื้อแล้วเงียบเกิน 30 วันหลุดจากแท็บ ทั้งที่ LINE ส่งข้อความได้ทุกเมื่อ (ไม่มีกรอบ 7 วันแบบ Meta)
-- 1) setting new_lead_max_days_by_channel = {"Line": 120} (ช่องทางที่ไม่อยู่ในนี้ใช้ new_lead_max_days = 30)
-- 2) dsales_new_lead_max_days(channel) (ภายใน) — จำนวนวันของช่องทาง (ไม่สนตัวพิมพ์ · รับเฉพาะตัวเลขจำนวนเต็ม 1–365 วัน นอกนั้นใช้ค่ากลาง)
-- 3) dsales_refresh_new_leads(): เหมือน 20261204110000 แต่ใช้จำนวนวันตามช่องทางทั้ง 3 จุด (candidate / เงื่อนไขเข้า / ลบแถวเก่า)
--    รับเฉพาะห้อง LINE ที่เพจอยู่ใน page_brand_map ชุดเดียวกับที่ Direct Sale ใช้เลือกห้องส่งข้อความ
--    + search_path ปักหมุด pg_temp ท้ายสุด + คืน max_days ในผล
--    list / counts / scoped ไม่ต้องแก้: อ่านจากตาราง dsales_new_leads ที่ refresh คัดแล้ว (ไม่มีเงื่อนไขวันของตัวเอง)
--    ห้อง lost ยังส่งได้ตามเกณฑ์เดิมของ dsales_new_lead_send_plan
-- 4) เติมห้อง LINE 31–120 วัน: ห้องที่เงียบ fetched_at ไม่ขยับ รอบ incremental จึงไม่หยิบ → ล้าง new_leads_refreshed_at แล้ว refresh เต็ม 1 รอบ
--    รอ advisory lock ของ refresh สูงสุด 30 วินาทีก่อนล้าง key เพื่อให้ cron รุ่นเดิมเขียน checkpoint เสร็จก่อน
--
-- Rollback (เลือกอย่างใดอย่างหนึ่ง):
--   ก) ย้อนเฉพาะช่วงวัน: update dsales.dsales_settings set value = '{}'::jsonb where key = 'new_lead_max_days_by_channel';
--      → refresh รอบถัดไป (นาทีที่ 15/45) ลบห้องที่เกิน 30 วันเอง
--   ข) ถอนทั้งหมด: สร้าง dsales_refresh_new_leads() ใหม่ตามข้อ 3) ของ 20261204110000 แล้ว
--      revoke all on function dsales.dsales_refresh_new_leads() from public, anon, authenticated;
--      drop function dsales.dsales_new_lead_max_days(text);
--      delete from dsales.dsales_settings where key = 'new_lead_max_days_by_channel';
--      → refresh รอบถัดไปลบห้องที่เกิน 30 วันเอง (ข้อมูลติดตามใน dsales_new_lead_follow / _logs ไม่ถูกลบ)

-- 1)
insert into dsales.dsales_settings (key, value) values
  ('new_lead_max_days_by_channel', '{"Line": 120}'::jsonb)
on conflict (key) do nothing;

-- 2)
-- แปลงเฉพาะ JSON number เป็น numeric แล้วเช็กช่วงและเศษก่อนแปลงเป็น integer เพื่อกัน overflow
create or replace function dsales.dsales_new_lead_max_days(p_channel text)
returns integer
language sql stable set search_path to 'dsales', 'public', 'pg_temp' as $$
  select coalesce(
    (select d.days::int
     from jsonb_each(case when jsonb_typeof(dsales.dsales_setting('new_lead_max_days_by_channel')) = 'object'
                          then dsales.dsales_setting('new_lead_max_days_by_channel') else '{}'::jsonb end) e
     cross join lateral (select case when jsonb_typeof(e.value) = 'number' then e.value::numeric end as days) d
     where lower(btrim(e.key)) = lower(btrim(p_channel))
       and d.days between 1 and 365 and d.days = trunc(d.days)
     order by e.key limit 1),
    (dsales.dsales_setting('new_lead_max_days') #>> '{}')::int,
    30)
$$;
revoke all on function dsales.dsales_new_lead_max_days(text) from public, anon, authenticated;

-- 3) เหมือน 20261204110000 + จำนวนวันตามช่องทาง (v_by) — ตรงที่เปลี่ยนมีหมายเหตุ "ตามช่องทาง"
create or replace function dsales.dsales_refresh_new_leads()
returns jsonb
language plpgsql security definer set search_path to 'dsales', 'public', 'pg_temp' as $$
declare
  v_start timestamptz := clock_timestamp();
  v_since timestamptz := coalesce((dsales.dsales_setting('new_leads_refreshed_at') #>> '{}')::timestamptz, '-infinity'::timestamptz);
  v_max int := coalesce((dsales.dsales_setting('new_lead_max_days') #>> '{}')::int, 30);
  v_off interval := coalesce((dsales.dsales_setting('chat_tz_offset') #>> '{}')::interval, interval '7 hours');
  v_ch text[] := array(select jsonb_array_elements_text(coalesce(dsales.dsales_setting('new_lead_channels'), '[]'::jsonb)));
  -- กลับด้าน page_brand_map เป็น {เพจ: แบรนด์} เพื่อใช้คัด LINE และระบุแบรนด์ด้วยข้อมูลชุดเดียว
  v_page_brands jsonb := (
    select coalesce(jsonb_object_agg(page, brand), '{}'::jsonb)
    from (
      select p.page, min(lower(b.key)) as brand
      from jsonb_each(coalesce(dsales.dsales_setting('page_brand_map'), '{}'::jsonb)) b
      cross join lateral jsonb_array_elements_text(b.value) p(page)
      where p.page is not null
      group by p.page
    ) pages
  );
  -- ตามช่องทาง: {"Line": 120, "Facebook": 30, ...} คีย์ = ค่าใน new_lead_channels ตรงตัว (= iim_sessions.channel)
  v_by jsonb := (select coalesce(jsonb_object_agg(c, dsales.dsales_new_lead_max_days(c)), '{}'::jsonb) from unnest(v_ch) c);
  -- ขอบหยาบ = ช่องทางที่ยาวสุด (กรองก่อนเทียบรายช่องทาง)
  v_from timestamptz := now() - make_interval(days => greatest(v_max, coalesce((select max(x.value::int) from jsonb_each_text(v_by) x), 0)));
  v_tags text[] := array(
    select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('excluded_room_tags'), '[]'::jsonb)) t
    union select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('new_lead_closed_tags'), '[]'::jsonb)) t);
  v_pre text[] := array(select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('excluded_room_tag_prefixes'), '[]'::jsonb)) t
                        where btrim(t) <> '');
  v_last_id bigint := coalesce((dsales.dsales_setting('new_leads_last_msg_id') #>> '{}')::bigint, 0);
  v_max_id bigint := (select max(id) from public.iim_messages);
  v_cand int; v_up int; v_del int; v_own int;
begin
  if not pg_try_advisory_xact_lock(hashtext('dsales_refresh_new_leads')) then
    return jsonb_build_object('skipped', true);
  end if;

  drop table if exists pg_temp._nl_cand;
  create temp table _nl_cand on commit drop as
    select s.ms_id from public.iim_sessions s
    where s.channel = any (v_ch) and s.last_time - v_off >= v_from
      and (lower(btrim(s.channel)) <> 'line' or v_page_brands ? s.page)
      and s.last_time - v_off >= now() - make_interval(days => coalesce((v_by ->> s.channel)::int, v_max)) -- ตามช่องทาง
      and (v_since = '-infinity'::timestamptz or s.fetched_at >= v_since - interval '1 hour')
    union
    select s.ms_id from public.iim_sessions s
    where v_last_id > 0 and s.channel = any (v_ch)
      and (lower(btrim(s.channel)) <> 'line' or v_page_brands ? s.page)
      and s.ms_id in (select m.ms_id from public.iim_messages m where m.id > v_last_id and m.dir = 'customer');
  get diagnostics v_cand = row_count;

  with msg as (
    select m.ms_id,
           min(m.time) filter (where m.dir = 'customer') as first_at,
           max(m.time) filter (where m.dir = 'customer') as last_at
    from dsales.dsales_chat_messages_v m
    where m.ms_id in (select ms_id from _nl_cand)
    group by m.ms_id
  ),
  tagmap as (
    select distinct on (lower(t.tag)) lower(t.tag) as tag, m.user_id
    from dsales.dsales_members m cross join unnest(m.jst_tags) as t(tag)
    where m.active
    order by lower(t.tag), m.user_id
  ),
  src as (
    select s.ms_id, s.channel, s.page, v_page_brands ->> s.page as brand, s.customer as name,
           tg.tag as owner_tag, tm.user_id as owner_id, g.first_at, g.last_at, lt.text as last_text, ad.post_id, ad.ad_title,
           st.stage, st.stage_tag
    from _nl_cand c
    join public.iim_sessions s on s.ms_id = c.ms_id
    join msg g on g.ms_id = c.ms_id
    left join lateral (
      select e.value ->> 'text' as tag
      from jsonb_array_elements(case when jsonb_typeof(s.tags) = 'array' then s.tags else '[]'::jsonb end) with ordinality as e(value, ord)
      where e.value ->> 'text' ilike 'admin\_%'
      order by e.ord limit 1
    ) tg on true
    left join tagmap tm on tm.tag = lower(tg.tag)
    left join lateral dsales.dsales_deal_stage(s.tags) st on true
    left join lateral (
      select left(m.text, 200) as text from dsales.dsales_chat_messages_v m
      where m.ms_id = c.ms_id and m.dir = 'customer' and m.fmt = 'txt'
      order by m.time desc, m.id desc limit 1
    ) lt on true
    left join lateral (
      select substring(m.text from 'post_id\\+":\\+"([0-9_]+)') as post_id,
             substring(m.text from 'ad_title\\+":\\+"([^"\\]*)') as ad_title
      from dsales.dsales_chat_messages_v m
      where m.ms_id = c.ms_id and m.fmt = 'system' and m.text like '%open\_ad%'
      order by m.time desc, m.id desc limit 1
    ) ad on true
    where g.last_at is not null
      and g.last_at >= now() - make_interval(days => coalesce((v_by ->> s.channel)::int, v_max)) -- ตามช่องทาง
      and not dsales.dsales_new_lead_out(s.ms_id, v_tags, v_pre)
  )
  insert into dsales.dsales_new_leads as t (ms_id, channel, page, brand, name, owner_tag, owner_id, first_customer_at, last_customer_at,
                                             last_customer_text, post_id, ad_title, stage, stage_tag, refreshed_at)
  select ms_id, channel, page, brand, name, owner_tag, owner_id, first_at, last_at, last_text, post_id, ad_title, stage, stage_tag, now() from src
  on conflict (ms_id) do update set
    channel = excluded.channel, page = excluded.page, brand = excluded.brand, name = excluded.name, owner_tag = excluded.owner_tag,
    owner_id = excluded.owner_id, first_customer_at = excluded.first_customer_at, last_customer_at = excluded.last_customer_at,
    last_customer_text = excluded.last_customer_text, post_id = excluded.post_id, ad_title = excluded.ad_title,
    stage = excluded.stage, stage_tag = excluded.stage_tag, refreshed_at = now()
  where (t.channel, t.page, t.brand, t.name, t.owner_tag, t.owner_id, t.first_customer_at, t.last_customer_at, t.last_customer_text, t.post_id, t.ad_title,
         t.stage, t.stage_tag)
        is distinct from
        (excluded.channel, excluded.page, excluded.brand, excluded.name, excluded.owner_tag, excluded.owner_id, excluded.first_customer_at,
         excluded.last_customer_at, excluded.last_customer_text, excluded.post_id, excluded.ad_title, excluded.stage, excluded.stage_tag);
  get diagnostics v_up = row_count;

  delete from dsales.dsales_new_leads n
  where n.last_customer_at < now() - make_interval(days => coalesce((v_by ->> n.channel)::int, v_max)) -- ตามช่องทาง
     or (lower(btrim(n.channel)) = 'line' and not coalesce(v_page_brands ? n.page, false))
     -- ห้องอาจเปลี่ยนเพจหรือช่องทางใน JST โดยแถวสรุปยังมีค่าเดิม
     or exists (
       select 1 from public.iim_sessions s
       where s.ms_id = n.ms_id and lower(btrim(s.channel)) = 'line'
         and not coalesce(v_page_brands ? s.page, false)
     )
     or dsales.dsales_new_lead_out(n.ms_id, v_tags, v_pre);
  get diagnostics v_del = row_count;

  with tagmap as (
    select distinct on (lower(t.tag)) lower(t.tag) as tag, m.user_id
    from dsales.dsales_members m cross join unnest(m.jst_tags) as t(tag)
    where m.active
    order by lower(t.tag), m.user_id
  )
  update dsales.dsales_new_leads n set owner_id = x.user_id, refreshed_at = now()
  from (select n2.ms_id, tm.user_id from dsales.dsales_new_leads n2 left join tagmap tm on tm.tag = lower(n2.owner_tag)) x
  where x.ms_id = n.ms_id and n.owner_id is distinct from x.user_id;
  get diagnostics v_own = row_count;

  insert into dsales.dsales_settings (key, value, updated_at) values ('new_leads_refreshed_at', to_jsonb(v_start), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into dsales.dsales_settings (key, value, updated_at) values ('new_leads_last_msg_id', to_jsonb(coalesce(v_max_id, v_last_id)), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('candidates', v_cand, 'upserted', v_up, 'deleted', v_del, 'owner_changed', v_own, 'max_days', v_by,
                            'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;
revoke all on function dsales.dsales_refresh_new_leads() from public, anon, authenticated;

-- 4) refresh เต็ม 1 รอบ เพื่อเติมห้อง LINE 31–120 วันที่เงียบอยู่
-- ถือ lock จนจบ transaction และ refresh ใน session เดียวกันขอ lock เดิมซ้ำได้
set local lock_timeout = '30s';
select pg_advisory_xact_lock(hashtext('dsales_refresh_new_leads'));
delete from dsales.dsales_settings where key = 'new_leads_refreshed_at';
select dsales.dsales_refresh_new_leads();
