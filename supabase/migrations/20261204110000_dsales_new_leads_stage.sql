-- dsales: สถานะดีลที่เซลล์ติดใน JST (tag hot_* / warm_* / cold_*) บนแท็บลูกค้าใหม่ — ไม่เกี่ยวกับกลุ่ม RFM (Hot/Warm/Cold ของ RFM คือคนซื้อครั้งเดียวตามความสด)
-- 1) dsales_deal_stage(tags) (ภายใน)  2) คอลัมน์ stage / stage_tag + เติมค่าแถวเดิม  3) refresh เก็บ stage
-- 4) scoped / list (p_stage) / counts (hot) — เปลี่ยน return type จึง drop แล้วสร้างใหม่
-- Rollback: ใช้นิยามเดิมจาก 20261204100000 (drop + create list/counts/scoped/refresh ตามไฟล์นั้น)
--   แล้ว drop function dsales.dsales_deal_stage(jsonb); alter table dsales.dsales_new_leads drop column stage, drop column stage_tag;

-- 1) tag ที่ขึ้นต้น hot_ / warm_ / cold_ (ไม่สนตัวพิมพ์) · หลาย tag → เอาที่ร้อนสุด (hot > warm > cold) แล้วตามตัวอักษร
create or replace function dsales.dsales_deal_stage(p_tags jsonb)
returns table(stage text, stage_tag text)
language sql immutable set search_path = dsales, public as $$
  select substring(lower(t) from '^(hot|warm|cold)_'), t
  from (select btrim(e.value ->> 'text') as t
        from jsonb_array_elements(case when jsonb_typeof(p_tags) = 'array' then p_tags else '[]'::jsonb end) e) x
  where t ~* '^(hot|warm|cold)_'
  order by array_position(array['hot', 'warm', 'cold'], substring(lower(t) from '^(hot|warm|cold)_')), t
  limit 1
$$;
revoke all on function dsales.dsales_deal_stage(jsonb) from public, anon, authenticated;

-- 2)
alter table dsales.dsales_new_leads add column if not exists stage text, add column if not exists stage_tag text;
alter table dsales.dsales_new_leads drop constraint if exists dsales_new_leads_stage_chk;
alter table dsales.dsales_new_leads add constraint dsales_new_leads_stage_chk check (stage in ('hot', 'warm', 'cold'));
update dsales.dsales_new_leads n set stage = st.stage, stage_tag = st.stage_tag
from public.iim_sessions s
left join lateral dsales.dsales_deal_stage(s.tags) st on true
where s.ms_id = n.ms_id and (n.stage, n.stage_tag) is distinct from (st.stage, st.stage_tag);

-- 3) เหมือน 20261204100000 + stage / stage_tag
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

  drop table if exists pg_temp._nl_cand;
  create temp table _nl_cand on commit drop as
    select s.ms_id from public.iim_sessions s
    where s.channel = any (v_ch) and s.last_time - v_off >= v_from
      and (v_since = '-infinity'::timestamptz or s.fetched_at >= v_since - interval '1 hour')
    union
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
    where g.last_at is not null and g.last_at >= v_from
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
  where n.last_customer_at < v_from or dsales.dsales_new_lead_out(n.ms_id, v_tags, v_pre);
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
  return jsonb_build_object('candidates', v_cand, 'upserted', v_up, 'deleted', v_del, 'owner_changed', v_own,
                            'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;
revoke all on function dsales.dsales_refresh_new_leads() from public, anon, authenticated;

-- 4) return type เปลี่ยน → drop แล้วสร้างใหม่
drop function if exists dsales.dsales_new_leads_counts(text, text);
drop function if exists dsales.dsales_new_leads_list(text, text, text, text, integer, integer);
drop function if exists dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz);

create function dsales.dsales_new_leads_scoped(p_mode text, p_uid uuid, p_brand text, p_now timestamptz default now())
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer, sort_rank integer)
language sql stable security definer set search_path = dsales, public as $$
  with cfg as (
    select coalesce((dsales.dsales_setting('new_lead_window_days') #>> '{}')::numeric, 7) as wd,
           coalesce((dsales.dsales_setting('new_lead_urgent_days') #>> '{}')::numeric, 2) as ud,
           coalesce(dsales.dsales_setting('new_lead_window_channels'), '["Facebook", "Instagram"]'::jsonb) as ch
  )
  select n.ms_id, n.channel, n.page, n.brand, n.name, n.owner_tag, n.owner_id, n.first_customer_at, n.last_customer_at,
         n.last_customer_text, n.post_id, n.ad_title, n.stage, n.stage_tag, w.win, w.hours_left,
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

-- p_stage: 'hot' | 'warm' | 'cold' | 'none' (ยังไม่มีสถานะ) · ต่อท้ายเพื่อให้การเรียกแบบเดิม 6 ตัวยังใช้ได้
create function dsales.dsales_new_leads_list(p_owner text default 'me', p_brand text default null, p_window text default null,
                                             p_search text default null, p_limit integer default 50, p_offset integer default 0,
                                             p_stage text default null)
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer, total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare o record; v_q text := lower(btrim(coalesce(p_search, ''))); v_w text := nullif(btrim(p_window), '');
        v_st text := lower(nullif(btrim(p_stage), ''));
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  if v_w is not null and v_w not in ('urgent', 'expired') then raise exception 'invalid_window'; end if;
  if v_st is not null and v_st not in ('hot', 'warm', 'cold', 'none') then raise exception 'invalid_stage'; end if;
  return query
  select s.ms_id, s.channel, s.page, s.brand, s.name, s.owner_tag, s.owner_id, s.first_customer_at, s.last_customer_at,
         s.last_customer_text, s.post_id, s.ad_title, s.stage, s.stage_tag, s.win, s.hours_left, s.silent_days, count(*) over ()
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s
  where (v_w is null or s.win = v_w)
    and (v_st is null or (v_st = 'none' and s.stage is null) or s.stage = v_st)
    and (v_q = '' or lower(coalesce(s.name, '')) like '%' || v_q || '%')
  order by s.sort_rank,
           case when s.sort_rank = 0 then s.hours_left end asc,
           case when s.sort_rank = 1 then s.last_customer_at end asc,
           case when s.sort_rank = 2 then s.last_customer_at end desc,
           s.ms_id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text) from public, anon;
grant execute on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text) to authenticated;

create function dsales.dsales_new_leads_counts(p_owner text default 'me', p_brand text default null)
returns table(total bigint, urgent bigint, expired bigint, hot bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
declare o record;
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  return query
  select count(*), count(*) filter (where s.win = 'urgent'), count(*) filter (where s.win = 'expired'), count(*) filter (where s.stage = 'hot')
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s;
end $$;
revoke all on function dsales.dsales_new_leads_counts(text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_counts(text, text) to authenticated;
