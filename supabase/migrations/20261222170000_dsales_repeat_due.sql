-- รายการ "ถึงรอบซื้อซ้ำ" ของหน้าลูกค้าของฉัน: ลูกค้าที่ซื้อ SKU เดิมซ้ำ ≥ repeat_min_times (3) วัน และตอนนี้ใกล้ถึง / เลยรอบปกติของตัวเอง
-- รอบ = ค่ากลางของระยะห่างระหว่างวันซื้อ SKU นั้น (7–180 วัน) จาก public.lendi_purchase_lines (อ่านอย่างเดียว ~24k แถว คำนวณตอนอ่าน)
-- วันถึงรอบ = วันซื้อ SKU นั้นล่าสุด + รอบ · แสดงตั้งแต่ repeat_lead_days (7) วันก่อนถึงรอบ จนเลยรอบไม่เกิน repeat_overdue_max_days (60) วัน
-- ลูกค้า 1 คน = 1 แถว (SKU ที่ซื้อบ่อยสุด → ซื้อล่าสุด) · ขอบเขต/สิทธิ์/ตัดลูกค้าเคสบริการ เหมือน dsales_base_customers
-- เฉพาะลูกค้าที่ติดต่อได้ตามกติกาเดิม (customer_base.eligible = ไม่ซื้อมา ≥ 30 วัน) หรือเป็นลีดของผู้เรียกอยู่แล้ว · ไม่รวม no_call
-- Rollback: drop function dsales.dsales_repeat_due(text, text, uuid, integer, integer); drop function dsales.dsales_repeat_cycles();
--           delete from dsales.dsales_settings where key in ('repeat_min_times', 'repeat_lead_days', 'repeat_overdue_max_days');
insert into dsales.dsales_settings (key, value) values
  ('repeat_min_times', '3'::jsonb), ('repeat_lead_days', '7'::jsonb), ('repeat_overdue_max_days', '60'::jsonb)
on conflict (key) do nothing;

create or replace function dsales.dsales_repeat_cycles()
returns table(phone text, sku text, product text, times integer, cycle_days integer, last_date date, due_in integer)
language sql stable security definer set search_path = dsales, public as $$
  with s as (
    select coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_min_times'), 3) as min_times,
           coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_lead_days'), 7) as lead_days,
           coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_overdue_max_days'), 60) as over_days,
           (now() at time zone 'Asia/Bangkok')::date as today
  ),
  d as (
    select distinct l.phone, l.sku, l.txn_date from public.lendi_purchase_lines l
    where l.phone is not null and l.sku is not null and l.txn_date is not null
  ),
  g as (select d.phone, d.sku, d.txn_date, d.txn_date - lag(d.txn_date) over (partition by d.phone, d.sku order by d.txn_date) as gap from d),
  c as (
    select g.phone, g.sku, count(*)::int as times, max(g.txn_date) as last_date,
           round(percentile_cont(0.5) within group (order by g.gap))::int as cyc
    from g group by g.phone, g.sku
  ),
  r as (
    select c.*, (c.last_date + c.cyc) - s.today as due_in,
           row_number() over (partition by c.phone order by c.times desc, c.last_date desc, c.sku) as rn
    from c cross join s
    where c.times >= s.min_times and c.cyc between 7 and 180
      and (c.last_date + c.cyc) - s.today between -s.over_days and s.lead_days
  )
  select r.phone, r.sku,
         (select left(max(coalesce(nullif(btrim(l.product_name), ''), l.sku)), 80) from public.lendi_purchase_lines l where l.phone = r.phone and l.sku = r.sku),
         r.times, r.cyc, r.last_date, r.due_in
  from r where r.rn = 1;
$$;
revoke all on function dsales.dsales_repeat_cycles() from public, anon, authenticated;

create or replace function dsales.dsales_repeat_due(p_scope text, p_brand text default null, p_as uuid default null, p_limit integer default 100, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  v_uid uuid := dsales.dsales_uid();
  v_admin boolean := dsales.dsales_is_admin();
  v_brand text := lower(nullif(btrim(p_brand), ''));
  v_excl text[] := array(select x.phone from dsales.dsales_excluded_customers() x);
  v_out jsonb;
begin
  if p_as is not null then
    if not v_admin then raise exception 'forbidden'; end if;
    v_uid := p_as;
  end if;
  with cand as (
    select b.phone_normalized, b.identity_id, b.name, b.chat_name, b.segment, b.rfm, b.ltv, b.order_count, b.last_order_date, b.brands,
           b.dormant_days, b.owner_tag, l.id as l_id, coalesce(l.owner_id, b.owner_id) as eff_owner,
           r.product, r.times, r.cycle_days, r.last_date, r.due_in
    from dsales.dsales_repeat_cycles() r
    join dsales.dsales_customer_base b on b.phone_normalized = r.phone
    left join dsales.dsales_leads l on l.phone_normalized = b.phone_normalized
    where (b.eligible or l.owner_id = v_uid)
      and not coalesce(l.no_call, false)
      and (v_brand is null or v_brand = any (b.brands))
      and not (b.phone_normalized = any (v_excl))
  ),
  scoped as (
    select c.* from cand c
    where case p_scope when 'mine' then c.eff_owner = v_uid
                       when 'pool' then c.eff_owner is null
                       when 'team' then v_admin
                       else false end
  ),
  page as (
    select x.* from scoped x order by x.due_in, x.phone_normalized
    limit least(greatest(coalesce(p_limit, 100), 0), 100) offset greatest(coalesce(p_offset, 0), 0)
  ),
  rooms as (select p.*, dsales.dsales_customer_rooms(p.phone_normalized) as r_json from page p)
  select jsonb_build_object(
    'counts', (select jsonb_build_object('total', count(*), 'over', count(*) filter (where due_in < 0),
                                         'today', count(*) filter (where due_in = 0), 'soon', count(*) filter (where due_in > 0)) from scoped),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'identity_id', p.identity_id, 'name', p.name, 'phone', p.phone_normalized, 'chat_name', p.chat_name, 'segment', p.segment,
        'rfm_segment', p.rfm, 'ltv', p.ltv, 'order_count', p.order_count, 'last_order_date', p.last_order_date, 'brands', p.brands,
        'total_count', 0, 'lead_id', p.l_id, 'taken', p.eff_owner is not null, 'mine', coalesce(p.eff_owner = v_uid, false), 'no_call', false,
        'reserved_by', case when v_admin and p.eff_owner is not null
                            then (select m.display_name from dsales.dsales_members m where m.user_id = p.eff_owner) end,
        'dormant_days', p.dormant_days, 'owner_tag', p.owner_tag, 'chat_rooms', p.r_json,
        'chat_brands', coalesce((select jsonb_agg(distinct e ->> 'brand') from jsonb_array_elements(p.r_json) e where (e ->> 'sendable')::boolean), '[]'::jsonb),
        'repeat', jsonb_build_object('product', p.product, 'times', p.times, 'cycleDays', p.cycle_days, 'last', p.last_date, 'dueIn', p.due_in)
      ) order by p.due_in, p.phone_normalized) from rooms p), '[]'::jsonb))
  into v_out;
  return v_out;
end $$;
revoke all on function dsales.dsales_repeat_due(text, text, uuid, integer, integer) from public, anon;
grant execute on function dsales.dsales_repeat_due(text, text, uuid, integer, integer) to authenticated;
