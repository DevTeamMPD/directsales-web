-- P3 แผน 3.1: Persona ลูกค้าจาก CDP (อ่านอย่างเดียว)
-- spec docs/superpowers/specs/2026-12-18-p3-cdp-persona-design.md · แผน docs/superpowers/plans/2026-12-21-p3-plan-3-1-persona-card.md
--
-- 1) ตาราง dsales_personas (ภายใน ไม่มี grant) เบอร์ละ 1 แถว = สมาชิก CDP ที่ dsales_norm_phone ตรงกับ dsales_customer_base
--    เก็บเฉพาะที่ใช้ขาย: แบรนด์ที่สมัคร, เพศ, จังหวัด, ติดตาม LINE, ลูก (วันเกิด/กำหนดคลอด, เพศ), สัตว์เลี้ยง (ชนิด สายพันธุ์ วันเกิด น้ำหนัก),
--    ประกันที่ยัง active (≤ 10) · ไม่เก็บชื่อเล่นลูก ชื่อสัตว์ ที่อยู่ อีเมล วันเกิดของสมาชิก
--    ผู้ใช้เลือก 2026-12-21: ใช้กับทุกสมาชิก CDP (ไม่กรอง consent — แสดงให้เซลล์ดูภายในเท่านั้น), เก็บข้อมูลสัตว์เลี้ยง (ขาย Hosttail ด้วย)
-- 2) dsales_refresh_personas() (ภายใน) เขียนเฉพาะแถวที่เปลี่ยน + ลบแถวที่ไม่ตรงแล้ว, advisory lock, คืนจำนวนแถวที่เขียน/ลบ
-- 3) dsales_persona(p_phone) สมาชิก: เซลล์ = เบอร์ของลีดที่ตัวเองเป็นเจ้าของ, หัวหน้า = ทุกเบอร์ (กติกาเดียวกับ dsales_rooms_for_phones)
--    อายุ (เดือน) / วันถึงกำหนดคลอด / วันประกันเหลือ คำนวณตอนอ่าน (เวลาไทย) — ไม่ต้อง refresh ทุกวัน
-- 4) cron dsales-refresh-customer-base เรียก dsales_refresh_personas() ต่อท้าย + สรุปครั้งแรก
--
-- Rollback:
--   select cron.alter_job((select jobid from cron.job where jobname = 'dsales-refresh-customer-base'),
--     command := 'select dsales.dsales_close_won_from_orders(); select dsales.dsales_release_stale_leads(); select dsales.dsales_seed_chat_links_by_name(); select dsales.dsales_refresh_customer_base();');
--   drop function dsales.dsales_persona(text), dsales.dsales_refresh_personas();
--   drop table dsales.dsales_personas;

-- 1) ตาราง --------------------------------------------------------------------------------------------------------
create table dsales.dsales_personas (
  phone_normalized text primary key,
  member_id uuid not null,
  brands text[] not null default '{}',
  gender text,
  province_code text,
  line_follow boolean not null default false,
  children jsonb not null default '[]',   -- [{born: 'YYYY-MM-DD', gender, due: boolean}]
  pets jsonb not null default '[]',       -- [{species, breed, born, weightKg}]
  warranties jsonb not null default '[]', -- [{sku, product, purchasedOn, expiresOn}] active ≤ 10
  refreshed_at timestamptz not null default now()
);
create index dsales_personas_member on dsales.dsales_personas (member_id);
alter table dsales.dsales_personas enable row level security;
revoke all on dsales.dsales_personas from public, anon, authenticated;

-- 2) refresh -------------------------------------------------------------------------------------------------------
create or replace function dsales.dsales_refresh_personas()
returns integer
language plpgsql
security definer
set search_path = dsales, public
as $$
declare v_up int; v_del int;
begin
  perform pg_advisory_xact_lock(hashtext('dsales_refresh_personas'));

  create temp table _p on commit drop as
  with m as (
    select distinct on (b.phone_normalized) b.phone_normalized, x.id as member_id, x.gender
    from cdp.members x
    join dsales.dsales_customer_base b on b.phone_normalized = dsales.dsales_norm_phone(x.phone)
    where not coalesce(x.is_test, false) and x.deleted_at is null and x.merged_into is null
    order by b.phone_normalized, x.updated_at desc nulls last
  )
  select m.phone_normalized, m.member_id,
    coalesce((select array_agg(mb.brand_id order by mb.brand_id) from cdp.member_brands mb where mb.member_id = m.member_id), '{}') as brands,
    nullif(m.gender, 'unspecified') as gender,
    (select mb.profile ->> 'province_code' from cdp.member_brands mb
      where mb.member_id = m.member_id and mb.profile ? 'province_code' order by mb.updated_at desc nulls last limit 1) as province_code,
    coalesce((select bool_or(mb.line_followed) from cdp.member_brands mb where mb.member_id = m.member_id), false) as line_follow,
    coalesce((select jsonb_agg(jsonb_build_object('born', to_char(c.birth_date, 'YYYY-MM-DD'), 'gender', nullif(c.gender, 'unspecified'),
                                                  'due', coalesce(c.is_due_date, false)) order by c.sort_order, c.birth_date)
              from cdp.bebeplay_children c where c.member_id = m.member_id), '[]') as children,
    coalesce((select jsonb_agg(jsonb_build_object('species', s.code, 'breed', coalesce(br.name_th, nullif(p.breed_other, '')),
                                                  'born', to_char(p.birth_date, 'YYYY-MM-DD'), 'weightKg', p.weight_kg) order by p.created_at)
              from cdp.hosttail_pets p left join cdp.pet_species s on s.id = p.species_id left join cdp.pet_breeds br on br.id = p.breed_id
              where p.member_id = m.member_id), '[]') as pets,
    coalesce((select jsonb_agg(w.j order by w.e) from (
                select w.expires_on as e, jsonb_build_object('sku', w.sku, 'product', w.product_name,
                         'purchasedOn', to_char(w.purchased_on, 'YYYY-MM-DD'), 'expiresOn', to_char(w.expires_on, 'YYYY-MM-DD')) as j
                from cdp.warranties w where w.member_id = m.member_id and w.status = 'active'
                order by w.expires_on nulls last limit 10) w), '[]') as warranties
  from m;

  insert into dsales.dsales_personas as t (phone_normalized, member_id, brands, gender, province_code, line_follow, children, pets, warranties, refreshed_at)
  select phone_normalized, member_id, brands, gender, province_code, line_follow, children, pets, warranties, now() from _p
  on conflict (phone_normalized) do update set
    member_id = excluded.member_id, brands = excluded.brands, gender = excluded.gender, province_code = excluded.province_code,
    line_follow = excluded.line_follow, children = excluded.children, pets = excluded.pets, warranties = excluded.warranties,
    refreshed_at = now()
  where (t.member_id, t.brands, t.gender, t.province_code, t.line_follow, t.children, t.pets, t.warranties)
        is distinct from (excluded.member_id, excluded.brands, excluded.gender, excluded.province_code, excluded.line_follow,
                          excluded.children, excluded.pets, excluded.warranties);
  get diagnostics v_up = row_count;

  delete from dsales.dsales_personas t where not exists (select 1 from _p where _p.phone_normalized = t.phone_normalized);
  get diagnostics v_del = row_count;
  drop table _p;
  return v_up + v_del;
end $$;
revoke all on function dsales.dsales_refresh_personas() from public, anon, authenticated;

-- 3) RPC -----------------------------------------------------------------------------------------------------------
create or replace function dsales.dsales_persona(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = dsales, public
as $$
declare
  me uuid := dsales.dsales_uid();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  p dsales.dsales_personas;
begin
  select * into p from dsales.dsales_personas where phone_normalized = btrim(p_phone);
  if p.phone_normalized is null then return null; end if;
  if not dsales.dsales_is_admin()
     and not exists (select 1 from dsales.dsales_leads l where l.phone_normalized = p.phone_normalized and l.owner_id = me) then
    return null;
  end if;
  return jsonb_build_object(
    'brands', to_jsonb(p.brands),
    'gender', p.gender,
    'province', coalesce((select pv.name_th from public.ht_provinces pv where pv.code = p.province_code), p.province_code),
    'lineFollow', p.line_follow,
    'children', coalesce((select jsonb_agg(
        jsonb_build_object('gender', c ->> 'gender', 'due', (c ->> 'due')::boolean,
          'months', case when not (c ->> 'due')::boolean and c ->> 'born' is not null
                         then (extract(year from age(v_today, (c ->> 'born')::date)) * 12 + extract(month from age(v_today, (c ->> 'born')::date)))::int end,
          'dueInDays', case when (c ->> 'due')::boolean and c ->> 'born' is not null then (c ->> 'born')::date - v_today end)
        order by o) from jsonb_array_elements(p.children) with ordinality e(c, o)), '[]'),
    'pets', coalesce((select jsonb_agg(
        jsonb_build_object('species', x ->> 'species', 'breed', x ->> 'breed', 'weightKg', (x ->> 'weightKg')::numeric,
          'months', case when x ->> 'born' is not null
                         then (extract(year from age(v_today, (x ->> 'born')::date)) * 12 + extract(month from age(v_today, (x ->> 'born')::date)))::int end)
        order by o) from jsonb_array_elements(p.pets) with ordinality e(x, o)), '[]'),
    'warranties', coalesce((select jsonb_agg(
        jsonb_build_object('sku', w ->> 'sku', 'product', w ->> 'product', 'purchasedOn', w ->> 'purchasedOn', 'expiresOn', w ->> 'expiresOn',
          'daysLeft', (w ->> 'expiresOn')::date - v_today)
        order by (w ->> 'expiresOn')::date nulls last) from jsonb_array_elements(p.warranties) w), '[]'),
    'refreshedAt', p.refreshed_at);
end $$;
revoke all on function dsales.dsales_persona(text) from public, anon;
grant execute on function dsales.dsales_persona(text) to authenticated;

-- 4) cron + สรุปครั้งแรก ----------------------------------------------------------------------------------------------
select cron.alter_job((select jobid from cron.job where jobname = 'dsales-refresh-customer-base'),
  command := $cron$select dsales.dsales_close_won_from_orders(); select dsales.dsales_release_stale_leads(); select dsales.dsales_seed_chat_links_by_name(); select dsales.dsales_refresh_customer_base(); select dsales.dsales_refresh_personas();$cron$);
select dsales.dsales_refresh_personas();
