-- AI ร่างข้อความ: สต็อกสินค้าของแบรนด์ (ไม่เสนอของที่หมด / ดันของที่ค้างสต็อก)
-- dsales_ai_stock(p_brand): แถวสต็อกล่าสุดจาก public.v_stock_forecast ของแบรนด์ (bebeplay = BBP + PYT, hosttail = HOT)
--   { snapshot, rows: [{ sku, name, qty (ขายได้ตอนนี้), s30 (ยอดขาย 30 วัน), status (Out / Critical / Low / Healthy / Overstock) }] }
-- ไม่ใช่ข้อมูลลูกค้า · สมาชิกเท่านั้น (dsales_uid) · อ่านอย่างเดียว · เว็บจับคู่ชื่อกับแคตตาล็อกเอง (lib/domain/stock.ts)
-- Rollback: drop function dsales.dsales_ai_stock(text);
create or replace function dsales.dsales_ai_stock(p_brand text) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  v_codes text[];
begin
  perform dsales.dsales_uid();
  v_codes := case p_brand when 'bebeplay' then array['BBP', 'PYT'] when 'hosttail' then array['HOT'] end;
  if v_codes is null then raise exception 'invalid_input'; end if;
  return jsonb_build_object(
    'snapshot', (select max(snapshot_date) from public.v_stock_forecast where brand = any(v_codes)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('sku', f.sku, 'name', left(coalesce(f.product_name, ''), 100), 'qty', coalesce(f.qty_available, 0),
                                          's30', coalesce(f.sales_30d, 0), 'status', f.stock_status))
      from public.v_stock_forecast f where f.brand = any(v_codes) and nullif(btrim(f.product_name), '') is not null), '[]'::jsonb));
end $$;
revoke all on function dsales.dsales_ai_stock(text) from public, anon;
grant execute on function dsales.dsales_ai_stock(text) to authenticated;
