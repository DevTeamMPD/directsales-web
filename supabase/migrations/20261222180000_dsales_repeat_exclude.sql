-- รายการถึงรอบซื้อซ้ำ: ไม่นับรายการที่ไม่ใช่สินค้า (ประกัน BEBECARE, อะไหล่รวม Dummy, ใบแจ้งหนี้ INVOICE, ของแถม, ค่าบริการ)
-- ก่อนแก้: 46 จากรายการทั้งหมดเป็น "bebecare warranty" (ออกพร้อมทุกออเดอร์ จึงดูเหมือนซื้อซ้ำ)
-- setting repeat_exclude_skus (เทียบ SKU ตรงตัว ไม่สนตัวพิมพ์) / repeat_exclude_keywords (คำในชื่อสินค้า) — แก้ได้ที่ dsales_settings
-- Rollback: รัน create or replace function dsales.dsales_repeat_cycles() จาก 20261222170000 อีกครั้ง แล้ว
--           delete from dsales.dsales_settings where key in ('repeat_exclude_skus', 'repeat_exclude_keywords');
insert into dsales.dsales_settings (key, value) values
  ('repeat_exclude_skus', '["BEBECARE", "Dummy", "INVOICE", "FGXXX01-ECOM", "SMPDXXXXX01"]'::jsonb),
  ('repeat_exclude_keywords', '["warranty", "ใบแจ้งหนี้", "ค่าบริการ", "free gift"]'::jsonb)
on conflict (key) do nothing;

create or replace function dsales.dsales_repeat_cycles()
returns table(phone text, sku text, product text, times integer, cycle_days integer, last_date date, due_in integer)
language sql stable security definer set search_path = dsales, public as $$
  with s as (
    select coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_min_times'), 3) as min_times,
           coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_lead_days'), 7) as lead_days,
           coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'repeat_overdue_max_days'), 60) as over_days,
           (now() at time zone 'Asia/Bangkok')::date as today,
           coalesce((select array(select lower(jsonb_array_elements_text(value))) from dsales.dsales_settings where key = 'repeat_exclude_skus'), '{}') as ex_skus,
           coalesce((select array(select lower(jsonb_array_elements_text(value))) from dsales.dsales_settings where key = 'repeat_exclude_keywords'), '{}') as ex_kw
  ),
  d as (
    select distinct l.phone, l.sku, l.txn_date from public.lendi_purchase_lines l cross join s
    where l.phone is not null and l.sku is not null and l.txn_date is not null
      and not (lower(l.sku) = any (s.ex_skus))
      and not exists (select 1 from unnest(s.ex_kw) k where position(k in lower(coalesce(l.product_name, ''))) > 0)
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
