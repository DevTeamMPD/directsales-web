-- AI ร่างข้อความ: ข้อมูลเชิงขายจากทุกแหล่งที่มีของลูกค้า 1 ราย (เพิ่มจาก dsales_ai_draft_context)
-- dsales_ai_draft_insights(p_lead) คืน:
--   cycleDays     = ค่ากลางของระยะห่างระหว่างวันที่ซื้อ (ต้องมี ≥ 3 วันซื้อ) · daysSinceLast = วันนับจากซื้อล่าสุด (public.lendi_purchase_lines)
--   repeat        = สินค้าที่ซื้อซ้ำ ≥ 2 วัน (สูงสุด 3)
--   alsoBought    = สินค้าที่ลูกค้าซึ่งซื้อ SKU เดียวกันมักซื้อด้วย และรายนี้ยังไม่เคยซื้อ (≥ 3 คน, สูงสุด 5)
--   warranties    = สินค้าที่ลงทะเบียนประกันไว้ (dsales_personas, สูงสุด 5) · gender
--   replyHour     = ชั่วโมง (เวลาไทย) ที่ลูกค้าพิมพ์แชตบ่อยที่สุด (ต้องมี ≥ 5 ข้อความ)
--   sent          = ข้อความที่ระบบส่งให้เบอร์นี้ล่าสุด 3 ข้อความ (ไม่นับโหมดทดสอบ)
--   approved      = template ที่เปิดใช้ของแบรนด์ (audience customer, สูงสุด 5) = ข้อความ/โปรที่หัวหน้าอนุมัติ
-- สิทธิ์เหมือน dsales_ai_draft_context (เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด) · อ่านอย่างเดียว
-- Rollback: drop function dsales.dsales_ai_draft_insights(uuid);
create or replace function dsales.dsales_ai_draft_insights(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  l dsales.dsales_leads;
  ps dsales.dsales_personas;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  select * into ps from dsales.dsales_personas where phone_normalized = l.phone_normalized;

  return jsonb_build_object(
    'cycleDays', (
      select case when count(*) >= 2 then round(percentile_cont(0.5) within group (order by g.gap))::int end
      from (select d.txn_date - lag(d.txn_date) over (order by d.txn_date) as gap
            from (select distinct txn_date from public.lendi_purchase_lines where phone = l.phone_normalized and txn_date is not null) d) g
      where g.gap is not null),
    'daysSinceLast', (select v_today - max(txn_date) from public.lendi_purchase_lines where phone = l.phone_normalized),
    'repeat', coalesce((
      select jsonb_agg(jsonb_build_object('product', r.product, 'times', r.times, 'last', r.last) order by r.times desc, r.last desc)
      from (select left(max(coalesce(product_name, sku)), 80) as product, count(distinct txn_date) as times, max(txn_date) as last
            from public.lendi_purchase_lines where phone = l.phone_normalized and sku is not null
            group by sku having count(distinct txn_date) >= 2 order by 2 desc, 3 desc limit 3) r), '[]'::jsonb),
    'alsoBought', coalesce((
      with mine as (select distinct sku from public.lendi_purchase_lines where phone = l.phone_normalized and sku is not null),
      peers as (select distinct p.phone from public.lendi_purchase_lines p join mine using (sku) where p.phone <> l.phone_normalized)
      select jsonb_agg(jsonb_build_object('product', a.product, 'buyers', a.buyers) order by a.buyers desc)
      from (select left(max(coalesce(p.product_name, p.sku)), 80) as product, count(distinct p.phone) as buyers
            from public.lendi_purchase_lines p join peers using (phone)
            where p.sku is not null and p.sku not in (select sku from mine)
            group by p.sku having count(distinct p.phone) >= 3 order by 2 desc limit 5) a), '[]'::jsonb),
    'warranties', coalesce((
      select jsonb_agg(jsonb_build_object('product', left(w ->> 'product', 80), 'purchasedOn', w ->> 'purchasedOn', 'expiresOn', w ->> 'expiresOn'))
      from (select w from jsonb_array_elements(coalesce(ps.warranties, '[]'::jsonb)) w limit 5) x), '[]'::jsonb),
    'gender', ps.gender,
    'replyHour', (
      select h.hr from (
        select extract(hour from m.time at time zone 'Asia/Bangkok')::int as hr, count(*) as n, sum(count(*)) over () as total
        from dsales.dsales_chat_links cl join dsales.dsales_chat_messages_v m on m.ms_id = cl.ms_id
        where cl.phone_normalized = l.phone_normalized and m.dir = 'customer' and m.time >= now() - interval '365 days'
        group by 1) h
      where h.total >= 5 order by h.n desc, h.hr limit 1),
    'sent', coalesce((
      select jsonb_agg(jsonb_build_object('at', to_char(q.sent_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'),
                                          'text', left(regexp_replace(coalesce(q.message_text, ''), '\s+', ' ', 'g'), 200)) order by q.sent_at desc)
      from (select sent_at, message_text from dsales.dsales_outreach_queue
            where phone_normalized = l.phone_normalized and status = 'sent' and not coalesce(test_redirect, false) and sent_at is not null
            order by sent_at desc limit 3) q), '[]'::jsonb),
    'approved', coalesce((
      select jsonb_agg(jsonb_build_object('name', left(t.name, 80), 'body', left(regexp_replace(t.body, '\s+', ' ', 'g'), 400)) order by t.updated_at desc)
      from (select name, body, updated_at from dsales.dsales_templates
            where brand = l.brand and active and 'customer' = any(audience) order by updated_at desc limit 5) t), '[]'::jsonb));
end $$;
revoke all on function dsales.dsales_ai_draft_insights(uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_insights(uuid) to authenticated;
