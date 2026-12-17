-- ลูกค้าใหม่ แผน 2: โพสต์โฆษณา + Product Segment
-- spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md (ส่วน 4-แผน 2)
-- แผน docs/superpowers/plans/2026-12-15-new-leads-plan-2-ad-posts.md
--
-- 1) ตาราง dsales_product_segments / dsales_ad_posts / dsales_ad_post_rooms (ภายใน ไม่มี grant) + seed หมวด › รุ่น
-- 2) dsales_refresh_ad_posts() (ภายใน · incremental ตาม id ข้อความ) — ไม่แก้ dsales_refresh_new_leads() (PR #16 แก้อยู่)
-- 3) dsales_fb_ad_match(title, date) (ภายใน) ชื่อแอด + วันที่คลิก → แอด / ชุดโฆษณา / แคมเปญ จาก public.fb_ads_* (อ่านอย่างเดียว)
--    คำนวณตอนอ่านเสมอ (ไม่เก็บ) เพราะ fb_ads_* sync วันละครั้ง — ข้อความวันนี้จะจับคู่ได้หลัง sync โดยไม่ต้อง refresh ซ้ำ
-- 4) RPC: dsales_product_segments_list / dsales_product_segment_save / dsales_ad_posts_list / dsales_ad_post_set
-- 5) dsales_new_leads_list คืน หมวด/รุ่น + แคมเปญของแอดล่าสุด (last touch) และแอดแรก (first touch) + ตัวกรอง p_category (ต่อท้าย)
-- 6) cron dsales-refresh-new-leads เรียก dsales_refresh_ad_posts() ต่อท้าย + สรุปครั้งแรก
--
-- Rollback:
--   select cron.alter_job((select jobid from cron.job where jobname = 'dsales-refresh-new-leads'),
--                         command := 'select dsales.dsales_refresh_new_leads()');
--   drop function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text, text);
--   (สร้าง dsales_new_leads_list ตัวเดิมจาก 20261204120000 ข้อ 7)
--   drop function dsales.dsales_ad_post_set(text, bigint), dsales.dsales_ad_posts_list(jsonb),
--                 dsales.dsales_product_segment_save(bigint, text, text, boolean), dsales.dsales_product_segments_list(),
--                 dsales.dsales_fb_ad_match(text, date), dsales.dsales_refresh_ad_posts();
--   drop table dsales.dsales_ad_post_rooms, dsales.dsales_ad_posts, dsales.dsales_product_segments;
--   delete from dsales.dsales_settings where key = 'ad_posts_last_msg_id';

-- 1) ตาราง ------------------------------------------------------------------------------------------------
create table dsales.dsales_product_segments (
  id bigint generated always as identity primary key,
  category text not null check (btrim(category) <> '' and length(category) <= 120),
  model text check (model is null or (btrim(model) <> '' and length(model) <= 120)),   -- null = ทั้งหมวด
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index dsales_product_segments_uniq on dsales.dsales_product_segments (lower(category), lower(coalesce(model, '')));

create table dsales.dsales_ad_posts (
  post_id text primary key,                     -- เช่น 123456789_987654321 (page_post)
  ad_title text,                                -- ชื่อโฆษณาล่าสุดที่เห็น
  first_seen timestamptz,
  last_seen timestamptz,
  rooms integer not null default 0,             -- จำนวนห้องที่ทักมาจากโพสต์นี้ (ทั้งหมด)
  segment_id bigint references dsales.dsales_product_segments (id),
  source text check (source in ('ai', 'manual')),
  ai_note text,
  updated_by uuid,
  updated_at timestamptz,
  refreshed_at timestamptz not null default now()
);
create index dsales_ad_posts_segment on dsales.dsales_ad_posts (segment_id);

create table dsales.dsales_ad_post_rooms (
  post_id text not null,
  ms_id bigint not null,
  first_at timestamptz not null,
  last_at timestamptz not null,
  primary key (post_id, ms_id)
);
create index dsales_ad_post_rooms_ms on dsales.dsales_ad_post_rooms (ms_id, first_at);

alter table dsales.dsales_product_segments enable row level security;
alter table dsales.dsales_ad_posts enable row level security;
alter table dsales.dsales_ad_post_rooms enable row level security;
revoke all on dsales.dsales_product_segments, dsales.dsales_ad_posts, dsales.dsales_ad_post_rooms from public, anon, authenticated;

insert into dsales.dsales_product_segments (category, model, sort_order) values
  ('Baby Fence (คอกกั้นเด็ก)', null, 10),
  ('Baby Fence (คอกกั้นเด็ก)', 'Homie', 11),
  ('Baby Fence (คอกกั้นเด็ก)', 'HugBear', 12),
  ('Baby Fence (คอกกั้นเด็ก)', 'HugBear-Robin Bird', 13),
  ('Baby Fence (คอกกั้นเด็ก)', 'Octopus', 14),
  ('Baby Fence (คอกกั้นเด็ก)', 'Baby Steps 4in1', 15),
  ('Baby Toy (ของเล่นเด็กเล็ก)', null, 20),
  ('Pet Mat (แผ่นรองสัตว์เลี้ยง)', null, 30),
  ('Custom playground', null, 40),
  ('Pet Fence (คอกสัตว์เลี้ยง)', null, 50),
  ('Baby Chair (เก้าอี้สำหรับเด็ก)', null, 60),
  ('Bedding (ที่นอนเด็ก)', null, 70),
  ('Baby Accessories (อุปกรณ์ของใช้สำหรับเด็ก)', null, 80),
  ('Playmat (ที่นอน เสื่อรองคลาน)', null, 90),
  ('Tableware (อุปกรณ์ทานอาหาร)', null, 100),
  ('Safety (อุปกรณ์ความปลอดภัย)', null, 110),
  ('Pet Food (อาหารสัตว์เลี้ยง)', null, 120),
  ('Baby Bed (เตียงนอนเด็ก)', null, 130),
  ('Pet Furniture (เฟอร์นิเจอร์สัตว์เลี้ยง)', null, 140),
  ('Baby Bath (อุปกรณ์ในห้องน้ำ)', null, 150),
  ('Baby Furniture (เฟอร์นิเจอร์เด็ก)', null, 160),
  ('Playspace', null, 170),
  ('Baby Snack (อาหารเด็กและทารก)', null, 180),
  ('Pet Feeders (อุปกรณ์ให้อาหาร)', null, 190),
  ('Maternity (อุปกรณ์สำหรับแม่)', null, 200),
  ('Playyard (ของเล่นสนาม)', null, 210),
  ('Baby Stroller (รถเข็นสำหรับเด็ก)', null, 220),
  ('Pet Bathroom (ห้องน้ำสัตว์เลี้ยง)', null, 230),
  ('Pet Accessories (อุปกรณ์สัตว์เลี้ยง)', null, 240),
  ('Slip mat (แผ่นกันลื่น)', null, 250),
  ('Cat Litter (ทรายแมว)', null, 260),
  ('Pet Bedsheet (ผ้าปูที่นอนสัตว์เลี้ยง)', null, 270),
  ('Pet Care Products (ผลิตภัณฑ์ดูแลสัตว์เลี้ยง)', null, 280),
  ('Pet Toy (ของเล่นสัตว์เลี้ยง)', null, 290),
  ('Pet Stroller (รถเข็นสัตว์เลี้ยง)', null, 300),
  ('Hygiene Product (ผลิตภัณฑ์ทำความสะอาดเด็ก)', null, 310);

-- 2) สรุปโพสต์โฆษณา (ภายใน · cron) -------------------------------------------------------------------------
-- อ่านเฉพาะข้อความ id > ad_posts_last_msg_id (ครั้งแรก = ทั้งตาราง) · params บางแถว escape เพี้ยน → regex แทน JSON
-- ไม่แตะ segment_id / source / ai_note (ค่าที่หัวหน้า/AI ตั้ง)
create function dsales.dsales_refresh_ad_posts()
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  v_last bigint := coalesce((dsales.dsales_setting('ad_posts_last_msg_id') #>> '{}')::bigint, 0);
  v_max bigint;
  v_msgs int; v_rooms int; v_posts int;
  v_start timestamptz := clock_timestamp();
begin
  if not pg_try_advisory_xact_lock(hashtext('dsales_refresh_ad_posts')) then
    return jsonb_build_object('skipped', true);
  end if;
  select max(id) into v_max from public.iim_messages;

  drop table if exists pg_temp._ap;
  create temp table _ap on commit drop as
    select x.id, x.ms_id, x.at, x.post_id, x.ad_title
    from (
      select m.id, m.ms_id, m.time as at,
             substring(m.text from 'post_id\\+":\\+"([0-9_]+)') as post_id,
             nullif(btrim(substring(m.text from 'ad_title\\+":\\+"([^"\\]*)')), '') as ad_title
      from dsales.dsales_chat_messages_v m
      where m.id > v_last and m.id <= v_max and m.fmt = 'system' and m.text like '%open\_ad%'
    ) x
    where x.post_id is not null and x.ms_id is not null;
  get diagnostics v_msgs = row_count;

  insert into dsales.dsales_ad_post_rooms as r (post_id, ms_id, first_at, last_at)
  select post_id, ms_id, min(at), max(at) from _ap group by post_id, ms_id
  on conflict (post_id, ms_id) do update set
    first_at = least(r.first_at, excluded.first_at), last_at = greatest(r.last_at, excluded.last_at)
  where excluded.first_at < r.first_at or excluded.last_at > r.last_at;
  get diagnostics v_rooms = row_count;

  with p as (
    select post_id, (array_agg(ad_title order by id desc) filter (where ad_title is not null))[1] as ad_title
    from _ap group by post_id
  ), agg as (
    select r.post_id, count(*)::int as rooms, min(r.first_at) as first_seen, max(r.last_at) as last_seen
    from dsales.dsales_ad_post_rooms r where r.post_id in (select post_id from p) group by r.post_id
  )
  insert into dsales.dsales_ad_posts as t (post_id, ad_title, first_seen, last_seen, rooms, refreshed_at)
  select a.post_id, p.ad_title, a.first_seen, a.last_seen, a.rooms, now() from agg a join p on p.post_id = a.post_id
  on conflict (post_id) do update set
    ad_title = coalesce(excluded.ad_title, t.ad_title), first_seen = excluded.first_seen, last_seen = excluded.last_seen,
    rooms = excluded.rooms, refreshed_at = now()
  where (t.ad_title, t.first_seen, t.last_seen, t.rooms)
        is distinct from (coalesce(excluded.ad_title, t.ad_title), excluded.first_seen, excluded.last_seen, excluded.rooms);
  get diagnostics v_posts = row_count;

  insert into dsales.dsales_settings (key, value, updated_at) values ('ad_posts_last_msg_id', to_jsonb(coalesce(v_max, v_last)), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();

  return jsonb_build_object('messages', v_msgs, 'rooms', v_rooms, 'upserted', v_posts,
                            'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;
revoke all on function dsales.dsales_refresh_ad_posts() from public, anon, authenticated;


-- 3) จับคู่แอด → แคมเปญ (ภายใน) -----------------------------------------------------------------------------
-- ชื่อแอดจากแชต (ad_title) ตรงกับ fb_ads_ads.name (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) แล้ว:
--   ทุกแอดที่ชื่อตรงอยู่แคมเปญเดียว            → match = 'name'
--   หลายแคมเปญ แต่มีแคมเปญเดียวที่ spend > 0 วันนั้น → match = 'spend' (p_date = วันที่คลิกตามเวลาไทย)
--   ยังซ้ำ / ไม่มี spend                         → match = 'ambiguous' (ระบุไม่ได้ — ไม่เดา)
--   ไม่เจอชื่อเลย                               → match = 'none'
-- แคมเปญเดียวแต่หลายแอด/ชุดโฆษณา: เลือกแอดที่มี spend วันนั้นก่อน แล้ว id มากสุด
create function dsales.dsales_fb_ad_match(p_title text, p_date date)
returns table(match text, fb_ad_id text, adset_name text, campaign_id text, campaign_name text)
language sql stable security definer set search_path = dsales, public as $$
  with c as (
    select a.id, a.adset_id, a.campaign_id,
           exists (select 1 from public.fb_ads_insights_daily i where i.date = p_date and i.ad_id = a.id and i.spend > 0) as spent
    from public.fb_ads_ads a
    where nullif(btrim(p_title), '') is not null and lower(btrim(a.name)) = lower(btrim(p_title))
  ), s as (
    select count(distinct c.campaign_id) as nc, count(distinct c.campaign_id) filter (where c.spent) as nsc from c
  ), pick as (
    select c.id, c.adset_id, c.campaign_id, case when s.nc = 1 then 'name' else 'spend' end as how
    from c cross join s
    where s.nc = 1 or (s.nsc = 1 and c.spent)
    order by c.spent desc, c.id desc
    limit 1
  )
  select case when s.nc = 0 then 'none' when p.id is null then 'ambiguous' else p.how end,
         p.id, ad.name, p.campaign_id, cp.name
  from s
  left join pick p on true
  left join public.fb_ads_adsets ad on ad.id = p.adset_id
  left join public.fb_ads_campaigns cp on cp.id = p.campaign_id
$$;
revoke all on function dsales.dsales_fb_ad_match(text, date) from public, anon, authenticated;

-- 4) RPC -----------------------------------------------------------------------------------------------------
-- รายการหมวด › รุ่น (สมาชิก) · posts = จำนวนโพสต์ที่ตั้งเป็นรายการนี้
create function dsales.dsales_product_segments_list()
returns table(id bigint, category text, model text, sort_order integer, active boolean, posts integer)
language plpgsql stable security definer set search_path = dsales, public as $$
begin
  perform dsales.dsales_uid();
  return query
  select s.id, s.category, s.model, s.sort_order, s.active,
         (select count(*)::int from dsales.dsales_ad_posts a where a.segment_id = s.id)
  from dsales.dsales_product_segments s
  order by s.sort_order, lower(s.category), s.model nulls first, s.id;
end $$;
revoke all on function dsales.dsales_product_segments_list() from public, anon;
grant execute on function dsales.dsales_product_segments_list() to authenticated;

-- เพิ่ม (p_id null) / แก้ชื่อ / ปิด-เปิดใช้ (หัวหน้า) · ปิดใช้แล้วโพสต์เดิมยังแสดงป้ายเดิม แต่เลือกใหม่ไม่ได้
create function dsales.dsales_product_segment_save(p_id bigint, p_category text, p_model text default null, p_active boolean default true)
returns bigint
language plpgsql security definer set search_path = dsales, public as $$
declare v_uid uuid := dsales.dsales_uid(); v_cat text := btrim(coalesce(p_category, '')); v_model text := nullif(btrim(coalesce(p_model, '')), '');
        v_id bigint;
begin
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  if v_cat = '' or length(v_cat) > 120 or length(coalesce(v_model, '')) > 120 then raise exception 'invalid_segment'; end if;
  if exists (select 1 from dsales.dsales_product_segments s
             where lower(s.category) = lower(v_cat) and lower(coalesce(s.model, '')) = lower(coalesce(v_model, ''))
               and s.id is distinct from p_id) then
    raise exception 'duplicate_segment';
  end if;
  if p_id is null then
    insert into dsales.dsales_product_segments (category, model, sort_order, active)
    values (v_cat, v_model,
            coalesce((select max(s.sort_order) from dsales.dsales_product_segments s where lower(s.category) = lower(v_cat)),
                     (select coalesce(max(s.sort_order), 0) + 10 from dsales.dsales_product_segments s)) + 1,
            coalesce(p_active, true))
    returning id into v_id;
  else
    update dsales.dsales_product_segments s
       set category = v_cat, model = v_model, active = coalesce(p_active, s.active), updated_at = now()
     where s.id = p_id
    returning s.id into v_id;
    if v_id is null then raise exception 'not_found'; end if;
  end if;
  return v_id;
end $$;
revoke all on function dsales.dsales_product_segment_save(bigint, text, text, boolean) from public, anon;
grant execute on function dsales.dsales_product_segment_save(bigint, text, text, boolean) to authenticated;

-- รายการโพสต์ (สมาชิก) · p_filters: status 'unset' | 'set' | null, category (ชื่อหมวด ตรงตัวไม่สนตัวพิมพ์), q (ค้นชื่อโฆษณา/post_id),
--                        limit (≤ 200, ค่าเริ่ม 100), offset · เรียง ยังไม่ระบุก่อน → ห้องมากก่อน → เห็นล่าสุดก่อน
-- แคมเปญ = จับคู่ชื่อโฆษณาล่าสุดกับวันที่เห็นล่าสุด (เวลาไทย) ทำหลังตัดหน้าแล้ว
create function dsales.dsales_ad_posts_list(p_filters jsonb default '{}'::jsonb)
returns table(post_id text, ad_title text, first_seen timestamptz, last_seen timestamptz, rooms integer,
              segment_id bigint, category text, model text, source text, ai_note text, updated_by_name text, updated_at timestamptz,
              ad_match text, fb_ad_id text, adset_name text, campaign_name text, total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare v_f jsonb := coalesce(p_filters, '{}'::jsonb);
        v_st text := lower(nullif(btrim(v_f ->> 'status'), ''));
        v_cat text := lower(nullif(btrim(v_f ->> 'category'), ''));
        v_q text := lower(btrim(coalesce(v_f ->> 'q', '')));
        v_lim int := least(greatest(coalesce((v_f ->> 'limit')::int, 100), 1), 200);
        v_off int := greatest(coalesce((v_f ->> 'offset')::int, 0), 0);
begin
  perform dsales.dsales_uid();
  if v_st is not null and v_st not in ('unset', 'set') then raise exception 'invalid_filter'; end if;
  return query
  with page as (
    select a.post_id, a.ad_title, a.first_seen, a.last_seen, a.rooms, a.segment_id, s.category, s.model, a.source, a.ai_note,
           m.display_name, a.updated_at, count(*) over () as total,
           row_number() over (order by (a.segment_id is not null), a.rooms desc, a.last_seen desc nulls last, a.post_id) as rn
    from dsales.dsales_ad_posts a
    left join dsales.dsales_product_segments s on s.id = a.segment_id
    left join dsales.dsales_members m on m.user_id = a.updated_by
    where (v_st is null or (v_st = 'unset' and a.segment_id is null) or (v_st = 'set' and a.segment_id is not null))
      and (v_cat is null or lower(s.category) = v_cat)
      and (v_q = '' or lower(coalesce(a.ad_title, '')) like '%' || v_q || '%' or a.post_id like '%' || v_q || '%')
    order by rn
    limit v_lim offset v_off
  )
  select p.post_id, p.ad_title, p.first_seen, p.last_seen, p.rooms, p.segment_id, p.category, p.model, p.source, p.ai_note,
         p.display_name, p.updated_at, fm.match, fm.fb_ad_id, fm.adset_name, fm.campaign_name, p.total
  from page p
  left join lateral dsales.dsales_fb_ad_match(p.ad_title, (p.last_seen at time zone 'Asia/Bangkok')::date) fm on true
  order by p.rn;
end $$;
revoke all on function dsales.dsales_ad_posts_list(jsonb) from public, anon;
grant execute on function dsales.dsales_ad_posts_list(jsonb) to authenticated;

-- ตั้งหมวด › รุ่น ของโพสต์ (หัวหน้า) · null = ล้าง · source = 'manual' (ล้าง = null)
-- segment ที่ปิดใช้เลือกใหม่ไม่ได้ (คงค่าเดิมได้)
create function dsales.dsales_ad_post_set(p_post_id text, p_segment_id bigint)
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare v_uid uuid := dsales.dsales_uid(); a dsales.dsales_ad_posts;
begin
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  select * into a from dsales.dsales_ad_posts where post_id = p_post_id for update;
  if not found then raise exception 'not_found'; end if;
  if p_segment_id is not null and p_segment_id is distinct from a.segment_id
     and not exists (select 1 from dsales.dsales_product_segments s where s.id = p_segment_id and s.active) then
    raise exception 'invalid_segment';
  end if;
  update dsales.dsales_ad_posts t
     set segment_id = p_segment_id,
         source = case when p_segment_id is null then null else 'manual' end,
         ai_note = case when p_segment_id is distinct from a.segment_id then null else t.ai_note end,
         updated_by = v_uid, updated_at = now()
   where t.post_id = p_post_id;
  return (select jsonb_build_object('post_id', x.post_id, 'segment_id', x.segment_id, 'source', x.source,
                                    'category', s.category, 'model', s.model, 'updated_at', x.updated_at)
          from dsales.dsales_ad_posts x left join dsales.dsales_product_segments s on s.id = x.segment_id
          where x.post_id = p_post_id);
end $$;
revoke all on function dsales.dsales_ad_post_set(text, bigint) from public, anon;
grant execute on function dsales.dsales_ad_post_set(text, bigint) to authenticated;

-- 5) แท็บลูกค้าใหม่ ------------------------------------------------------------------------------------------
-- เหมือน 20261204120000 ข้อ 7 + หมวด/รุ่น ของโพสต์ล่าสุด + ตัวกรอง p_category (ชื่อหมวด ไม่สนตัวพิมพ์ | 'none' = ยังไม่ระบุ)
-- + แอดล่าสุด (last touch = post_id ของ dsales_new_leads, วันที่คลิกล่าสุดของห้องนั้น) และแอดแรก (first touch = โพสต์ที่ห้องเห็นก่อนสุด)
--   จับคู่แคมเปญหลังตัดหน้าแล้ว (≤ 200 แถว) เพื่อไม่ต้องจับคู่ทุกห้อง
drop function if exists dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text);
create function dsales.dsales_new_leads_list(p_owner text default 'me', p_brand text default null, p_window text default null,
                                             p_search text default null, p_limit integer default 50, p_offset integer default 0,
                                             p_stage text default null, p_follow text default null, p_category text default null)
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer,
              follow_status text, callback_date date, interest text, last_contact_at timestamptz, last_rep_name text, queued boolean,
              segment_category text, segment_model text, ad_match text, campaign_name text, adset_name text,
              first_ad_title text, first_ad_at timestamptz, first_campaign_name text, total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare o record; v_q text := lower(btrim(coalesce(p_search, ''))); v_w text := nullif(btrim(p_window), '');
        v_st text := lower(nullif(btrim(p_stage), '')); v_f text := lower(nullif(btrim(p_follow), ''));
        v_c text := lower(nullif(btrim(p_category), ''));
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  if v_w is not null and v_w not in ('urgent', 'expired') then raise exception 'invalid_window'; end if;
  if v_st is not null and v_st not in ('hot', 'warm', 'cold', 'none') then raise exception 'invalid_stage'; end if;
  if v_f is not null and v_f not in ('todo', 'today', 'closed') then raise exception 'invalid_follow'; end if;
  return query
  with pg as (
    select s.ms_id, s.channel, s.page, s.brand, s.name, s.owner_tag, s.owner_id, s.first_customer_at, s.last_customer_at,
           s.last_customer_text, s.post_id, s.ad_title, s.stage, s.stage_tag, s.win, s.hours_left, s.silent_days,
           s.follow_status, s.callback_date, s.interest, s.last_contact_at, m.display_name, s.queued,
           sg.category, sg.model, count(*) over () as total,
           row_number() over (order by s.sort_rank,
                                       case when s.sort_rank = 0 then s.hours_left end asc,
                                       case when s.sort_rank = 1 then s.last_customer_at end asc,
                                       case when s.sort_rank = 2 then s.last_customer_at end desc,
                                       case when s.sort_rank = 3 then s.last_contact_at end desc nulls last,
                                       s.ms_id) as rn
    from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s
    left join dsales.dsales_members m on m.user_id = s.last_rep_id
    left join dsales.dsales_ad_posts ap on ap.post_id = s.post_id
    left join dsales.dsales_product_segments sg on sg.id = ap.segment_id
    where (v_w is null or (s.win = v_w and not s.is_closed))
      and (v_st is null or (v_st = 'none' and s.stage is null) or s.stage = v_st)
      and (v_f is null or (v_f = 'todo' and s.follow_status = 'new') or (v_f = 'today' and s.is_today) or (v_f = 'closed' and s.is_closed))
      and (v_c is null or (v_c = 'none' and sg.id is null) or lower(sg.category) = v_c)
      and (v_q = '' or lower(coalesce(s.name, '')) like '%' || v_q || '%')
    order by rn
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
  )
  select p.ms_id, p.channel, p.page, p.brand, p.name, p.owner_tag, p.owner_id, p.first_customer_at, p.last_customer_at,
         p.last_customer_text, p.post_id, p.ad_title, p.stage, p.stage_tag, p.win, p.hours_left, p.silent_days,
         p.follow_status, p.callback_date, p.interest, p.last_contact_at, p.display_name, p.queued,
         p.category, p.model, lm.match, lm.campaign_name, lm.adset_name,
         ft.ad_title, ft.first_at, fm.campaign_name, p.total
  from pg p
  left join dsales.dsales_ad_post_rooms lr on lr.post_id = p.post_id and lr.ms_id = p.ms_id
  left join lateral (
    select x.match, x.campaign_name, x.adset_name
    from dsales.dsales_fb_ad_match(p.ad_title, (coalesce(lr.last_at, p.last_customer_at) at time zone 'Asia/Bangkok')::date) x
    where p.post_id is not null
  ) lm on true
  left join lateral (
    select r.post_id, r.first_at, a.ad_title from dsales.dsales_ad_post_rooms r
    join dsales.dsales_ad_posts a on a.post_id = r.post_id
    where r.ms_id = p.ms_id order by r.first_at, r.post_id limit 1
  ) ft on true
  left join lateral dsales.dsales_fb_ad_match(ft.ad_title, (ft.first_at at time zone 'Asia/Bangkok')::date) fm on ft.post_id is not null
  order by p.rn;
end $$;
revoke all on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text, text) to authenticated;

-- 6) cron + สรุปครั้งแรก --------------------------------------------------------------------------------------
select cron.alter_job((select jobid from cron.job where jobname = 'dsales-refresh-new-leads'),
                      command := $cron$select dsales.dsales_refresh_new_leads(); select dsales.dsales_refresh_ad_posts();$cron$);
select dsales.dsales_refresh_ad_posts();
