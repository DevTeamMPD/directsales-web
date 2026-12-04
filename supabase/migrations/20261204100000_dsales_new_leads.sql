-- dsales: Segment "ลูกค้าใหม่" — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order ที่ระบบรู้จัก + นาฬิกา 7 วันของ Meta
-- spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md · plan docs/superpowers/plans/2026-12-04-new-leads-plan-1.md
-- 1) settings  2) ตาราง dsales_new_leads (ภายใน)  3) dsales_new_lead_out (ห้องที่ไม่นับ)  4) dsales_refresh_new_leads (incremental)
-- 5) dsales_new_leads_scoped (ภายใน: สถานะนาฬิกา)  6) RPC list / counts  7) cron ทุก 30 นาที + refresh ครั้งแรก
-- Rollback: select cron.unschedule('dsales-refresh-new-leads');
--   drop function dsales.dsales_new_leads_counts(text, text); drop function dsales.dsales_new_leads_list(text, text, text, text, integer, integer);
--   drop function dsales.dsales_new_lead_owner(text); drop function dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz);
--   drop function dsales.dsales_refresh_new_leads(); drop function dsales.dsales_new_lead_out(bigint, text[], text[]);
--   drop table dsales.dsales_new_leads;
--   delete from dsales.dsales_settings where key in ('new_lead_channels', 'new_lead_window_channels', 'new_lead_window_days',
--     'new_lead_urgent_days', 'new_lead_max_days', 'new_lead_closed_tags', 'new_leads_refreshed_at',
--     'new_leads_last_msg_id');

-- 1)
insert into dsales.dsales_settings (key, value) values
  ('new_lead_channels', '["Facebook", "Instagram", "Line", "TikTok", "WebChat"]'::jsonb),
  ('new_lead_window_channels', '["Facebook", "Instagram"]'::jsonb),
  ('new_lead_window_days', '7'::jsonb),
  ('new_lead_urgent_days', '2'::jsonb),
  ('new_lead_max_days', '30'::jsonb),
  ('new_lead_closed_tags', '["ปิดการขาย"]'::jsonb)
on conflict (key) do nothing;

-- 2)
create table if not exists dsales.dsales_new_leads (
  ms_id bigint primary key,
  channel text not null,
  page text,
  brand text,                          -- จาก setting page_brand_map (null = เพจนอกแบรนด์)
  name text,
  owner_tag text,                      -- tag Admin_* ตัวแรกของห้อง
  owner_id uuid references auth.users(id) on delete set null,
  first_customer_at timestamptz not null,
  last_customer_at timestamptz not null,
  last_customer_text text,
  post_id text,                        -- โพสต์โฆษณาล่าสุดที่ลูกค้าทักมา
  ad_title text,
  refreshed_at timestamptz not null default now()
);
create index if not exists dsales_new_leads_owner_idx on dsales.dsales_new_leads (owner_id, last_customer_at);
alter table dsales.dsales_new_leads enable row level security;
revoke all on table dsales.dsales_new_leads from public, anon, authenticated;

-- 3) ห้องที่ไม่นับเป็นลีดใหม่ (tag ปิดการขาย / tag CS ตาม excluded_room_tags + prefix / ผูกเบอร์ที่มี order)
--    p_tags, p_pre = ตัวพิมพ์เล็ก ตัดช่องว่างแล้ว
create or replace function dsales.dsales_new_lead_out(p_ms bigint, p_tags text[], p_pre text[])
returns boolean
language sql stable security definer set search_path = dsales, public as $$
  select exists (
    select 1 from public.iim_sessions s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.tags) = 'array' then s.tags else '[]'::jsonb end) e
    where s.ms_id = p_ms
      and (lower(btrim(e.value ->> 'text')) = any (p_tags)
           or exists (select 1 from unnest(p_pre) p where left(lower(btrim(e.value ->> 'text')), length(p)) = p))
  ) or exists (
    select 1 from dsales.dsales_chat_links cl
    join dsales.dsales_customer_base b on b.phone_normalized = cl.phone_normalized
    where cl.ms_id = p_ms and coalesce(b.order_count, 0) > 0
  )
$$;
revoke all on function dsales.dsales_new_lead_out(bigint, text[], text[]) from public, anon, authenticated;

-- 4) สรุปลีดใหม่ (ภายใน · cron) — candidate = ห้องที่ตัวอัปเดต iim ดึงมาตั้งแต่รอบก่อน (fetched_at, เผื่อ 1 ชม.)
--    + ห้องที่มีข้อความลูกค้าใหม่ (iim_messages.id > new_leads_last_msg_id) — บางห้องได้ข้อความใหม่โดย fetched_at / last_time ไม่ขยับ
--    แถวเดิมทั้งหมดตรวจเงื่อนไขออกและเจ้าของใหม่ทุกรอบ (ตาราง ≤ ~10k แถว) · เขียนเฉพาะแถวที่เปลี่ยน
create or replace function dsales.dsales_refresh_new_leads()
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  v_start timestamptz := clock_timestamp();
  v_since timestamptz := coalesce((dsales.dsales_setting('new_leads_refreshed_at') #>> '{}')::timestamptz, '-infinity'::timestamptz);
  v_max int := coalesce((dsales.dsales_setting('new_lead_max_days') #>> '{}')::int, 30);
  v_off interval := coalesce((dsales.dsales_setting('chat_tz_offset') #>> '{}')::interval, interval '7 hours');
  v_from timestamptz := now() - make_interval(days => v_max);
  v_ch text[] := array(select jsonb_array_elements_text(coalesce(dsales.dsales_setting('new_lead_channels'), '[]'::jsonb)));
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

  drop table if exists pg_temp._nl_cand; -- เรียกซ้ำในธุรกรรมเดียวได้ (SQL test เรียก 4 ครั้ง) · ระบุ pg_temp กันลบตารางชื่อเดียวกันใน public
  create temp table _nl_cand on commit drop as
    select s.ms_id from public.iim_sessions s
    where s.channel = any (v_ch) and s.last_time - v_off >= v_from
      and (v_since = '-infinity'::timestamptz or s.fetched_at >= v_since - interval '1 hour')
    union
    -- ข้อความลูกค้าใหม่ตั้งแต่รอบก่อน (ไม่กรอง last_time — เช็ก 30 วันจากเวลาข้อความลูกค้า g.last_at ด้านล่าง) · รอบแรกข้าม (ฝั่งบนครอบหมดแล้ว)
    select s.ms_id from public.iim_sessions s
    where v_last_id > 0 and s.channel = any (v_ch)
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
  pmap as (
    select lower(b.key) as brand, jsonb_array_elements_text(b.value) as page
    from jsonb_each(coalesce(dsales.dsales_setting('page_brand_map'), '{}'::jsonb)) b
  ),
  tagmap as (
    select distinct on (lower(t.tag)) lower(t.tag) as tag, m.user_id
    from dsales.dsales_members m cross join unnest(m.jst_tags) as t(tag)
    where m.active
    order by lower(t.tag), m.user_id
  ),
  src as (
    select s.ms_id, s.channel, s.page, (select pm.brand from pmap pm where pm.page = s.page limit 1) as brand, s.customer as name,
           tg.tag as owner_tag, tm.user_id as owner_id, g.first_at, g.last_at, lt.text as last_text, ad.post_id, ad.ad_title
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
    where g.last_at is not null and g.last_at >= v_from
      and not dsales.dsales_new_lead_out(s.ms_id, v_tags, v_pre)
  )
  insert into dsales.dsales_new_leads as t (ms_id, channel, page, brand, name, owner_tag, owner_id, first_customer_at, last_customer_at,
                                             last_customer_text, post_id, ad_title, refreshed_at)
  select ms_id, channel, page, brand, name, owner_tag, owner_id, first_at, last_at, last_text, post_id, ad_title, now() from src
  on conflict (ms_id) do update set
    channel = excluded.channel, page = excluded.page, brand = excluded.brand, name = excluded.name, owner_tag = excluded.owner_tag,
    owner_id = excluded.owner_id, first_customer_at = excluded.first_customer_at, last_customer_at = excluded.last_customer_at,
    last_customer_text = excluded.last_customer_text, post_id = excluded.post_id, ad_title = excluded.ad_title, refreshed_at = now()
  where (t.channel, t.page, t.brand, t.name, t.owner_tag, t.owner_id, t.first_customer_at, t.last_customer_at, t.last_customer_text, t.post_id, t.ad_title)
        is distinct from
        (excluded.channel, excluded.page, excluded.brand, excluded.name, excluded.owner_tag, excluded.owner_id, excluded.first_customer_at,
         excluded.last_customer_at, excluded.last_customer_text, excluded.post_id, excluded.ad_title);
  get diagnostics v_up = row_count;

  delete from dsales.dsales_new_leads n
  where n.last_customer_at < v_from or dsales.dsales_new_lead_out(n.ms_id, v_tags, v_pre);
  get diagnostics v_del = row_count;

  -- หัวหน้าเปลี่ยนการผูก tag ↔ เซลล์ → เจ้าของของแถวเดิมตามทันในรอบนี้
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
  return jsonb_build_object('candidates', v_cand, 'upserted', v_up, 'deleted', v_del, 'owner_changed', v_own,
                            'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;
revoke all on function dsales.dsales_refresh_new_leads() from public, anon, authenticated;

-- 5) แถวตามขอบเขต + สถานะนาฬิกา (ภายใน) — ที่เดียวที่คำนวณ open / urgent / expired / none
--    p_mode: 'one' (owner_id = p_uid) | 'none' (ไม่มีเจ้าของ) | 'all'
create or replace function dsales.dsales_new_leads_scoped(p_mode text, p_uid uuid, p_brand text, p_now timestamptz default now())
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              win text, hours_left numeric, silent_days integer, sort_rank integer)
language sql stable security definer set search_path = dsales, public as $$
  with cfg as (
    select coalesce((dsales.dsales_setting('new_lead_window_days') #>> '{}')::numeric, 7) as wd,
           coalesce((dsales.dsales_setting('new_lead_urgent_days') #>> '{}')::numeric, 2) as ud,
           coalesce(dsales.dsales_setting('new_lead_window_channels'), '["Facebook", "Instagram"]'::jsonb) as ch
  )
  select n.ms_id, n.channel, n.page, n.brand, n.name, n.owner_tag, n.owner_id, n.first_customer_at, n.last_customer_at,
         n.last_customer_text, n.post_id, n.ad_title, w.win, w.hours_left,
         floor(extract(epoch from p_now - n.last_customer_at) / 86400)::int,
         case w.win when 'none' then 1 when 'expired' then 2 else 0 end
  from dsales.dsales_new_leads n
  cross join cfg
  cross join lateral (
    select case when cfg.ch ? n.channel then cfg.wd * 24 - extract(epoch from p_now - n.last_customer_at)::numeric / 3600 end as h
  ) x
  cross join lateral (
    select case when x.h is null then 'none' when x.h <= 0 then 'expired' when x.h <= cfg.ud * 24 then 'urgent' else 'open' end as win,
           round(x.h, 1) as hours_left
  ) w
  where case p_mode when 'one' then n.owner_id = p_uid when 'none' then n.owner_id is null else true end
    and (nullif(btrim(p_brand), '') is null or n.brand = lower(btrim(p_brand)))
$$;
revoke all on function dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz) from public, anon, authenticated;

-- 6) ขอบเขตที่ผู้เรียกขอ (ภายใน): 'me' (ค่าเริ่ม) | 'all' / 'none' (หัวหน้า) | uuid ของสมาชิก (ตัวเอง หรือหัวหน้าดูแทนเซลล์)
create or replace function dsales.dsales_new_lead_owner(p_owner text)
returns table(mode text, uid uuid)
language plpgsql stable security definer set search_path = dsales, public as $$
declare v_me uuid := dsales.dsales_uid(); v_o text := coalesce(nullif(btrim(p_owner), ''), 'me'); v_u uuid;
begin
  if v_o = 'me' then return query select 'one'::text, v_me; return; end if;
  if v_o in ('all', 'none') then
    if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
    return query select v_o, null::uuid; return;
  end if;
  begin v_u := v_o::uuid; exception when invalid_text_representation then raise exception 'invalid_owner'; end;
  return query select 'one'::text, dsales.dsales_actor(v_u);
end $$;
revoke all on function dsales.dsales_new_lead_owner(text) from public, anon, authenticated;

create or replace function dsales.dsales_new_leads_list(p_owner text default 'me', p_brand text default null, p_window text default null,
                                                       p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              win text, hours_left numeric, silent_days integer, total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare o record; v_q text := lower(btrim(coalesce(p_search, ''))); v_w text := nullif(btrim(p_window), '');
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  if v_w is not null and v_w not in ('urgent', 'expired') then raise exception 'invalid_window'; end if;
  return query
  select s.ms_id, s.channel, s.page, s.brand, s.name, s.owner_tag, s.owner_id, s.first_customer_at, s.last_customer_at,
         s.last_customer_text, s.post_id, s.ad_title, s.win, s.hours_left, s.silent_days, count(*) over ()
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s
  where (v_w is null or s.win = v_w)
    and (v_q = '' or lower(coalesce(s.name, '')) like '%' || v_q || '%')
  order by s.sort_rank,
           case when s.sort_rank = 0 then s.hours_left end asc,
           case when s.sort_rank = 1 then s.last_customer_at end asc,
           case when s.sort_rank = 2 then s.last_customer_at end desc,
           s.ms_id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer) from public, anon;
grant execute on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer) to authenticated;

create or replace function dsales.dsales_new_leads_counts(p_owner text default 'me', p_brand text default null)
returns table(total bigint, urgent bigint, expired bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
declare o record;
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  return query
  select count(*), count(*) filter (where s.win = 'urgent'), count(*) filter (where s.win = 'expired')
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s;
end $$;
revoke all on function dsales.dsales_new_leads_counts(text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_counts(text, text) to authenticated;

-- 7) cron ทุก 30 นาที (นาทีที่ 15 / 45 หลังรอบอัปเดต iim) + สรุปครั้งแรก
select cron.schedule('dsales-refresh-new-leads', '15,45 * * * *', $cron$select dsales.dsales_refresh_new_leads()$cron$);
select dsales.dsales_refresh_new_leads();
