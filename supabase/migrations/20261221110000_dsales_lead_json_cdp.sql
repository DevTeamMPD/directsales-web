-- P3: dsales_lead_json คืน cdp (boolean) = เบอร์ของลีดเป็นสมาชิก CDP (อยู่ใน dsales_personas) — ตัวกรอง "ลูกค้า CDP" + ป้าย CDP ในหน้า /leads
-- ไม่เปิดเผยข้อมูล persona ในรายการลีด (ดูรายละเอียดผ่าน dsales_persona ที่ตรวจสิทธิ์เอง) · นิยามอื่นเหมือน 20261126140000 ทุกอย่าง
-- Rollback: สร้าง dsales_lead_json ตัวเดิมจาก 20261126140000_dsales_lead_json_rfm.sql
create or replace function dsales.dsales_lead_json(l dsales.dsales_leads)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'dsales', 'public'
as $function$
  select jsonb_build_object(
    'id', l.id, 'name', l.name, 'phone', l.phone, 'address', l.address, 'shop', l.shop, 'chatName', l.chat_name, 'channels', l.channels,
    'brand', l.brand, 'source', l.source, 'campaignId', l.campaign_id, 'owner', l.owner_id, 'status', l.status, 'callback', l.callback_date,
    'interest', coalesce(l.interest, ''), 'closedBills', to_jsonb(l.closed_bills), 'closedAmount', l.closed_amount, 'closedAt', l.closed_at,
    'claimedBy', l.claimed_by, 'claimedAt', l.claimed_at, 'noCall', l.no_call, 'noCallBy', l.no_call_by, 'noCallAt', l.no_call_at,
    'releasedBy', to_jsonb(l.released_by), 'autoSkip', l.auto_skip, 'identityId', l.identity_id, 'dsSince', case when l.owner_id is not null then l.ds_since end,
    'ai', l.ai,
    'bills', coalesce(pl.bills, '[]'::jsonb), 'total', coalesce(pl.total, 0), 'lastBuy', pl.last_buy, 'orders', coalesce(pl.orders, 0),
    'rfm', cb.rfm, 'dormantDays', cb.dormant_days,
    'cdp', exists (select 1 from dsales.dsales_personas pe where pe.phone_normalized = l.phone_normalized),
    'interactions', coalesce(ix.items, '[]'::jsonb))
  from (select 1) x
  left join dsales.dsales_customer_base cb on cb.phone_normalized = l.phone_normalized
  left join lateral (
    select to_jsonb(coalesce((array_agg(distinct nullif(btrim(p.bill_no), '') order by nullif(btrim(p.bill_no), '') desc))[1:6], '{}'::text[])) as bills,
           sum(coalesce(p.amount, p.estimated_amount)) as total, max(p.txn_date) as last_buy,
           count(distinct coalesce(nullif(btrim(p.bill_no), ''), p.order_no)) as orders
    from public.lendi_purchase_lines p where p.phone = l.phone_normalized) pl on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', i.id, 'type', i.type, 'date', i.created_at, 'rep', i.rep_id, 'result', i.result, 'note', i.note, 'due', i.due, 'bills', to_jsonb(i.bills)) order by i.created_at) as items
    from (select * from dsales.dsales_interactions where lead_id = l.id order by created_at desc limit 30) i) ix on true
$function$;
