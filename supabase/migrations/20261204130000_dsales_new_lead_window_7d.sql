-- dsales: ลูกค้าใหม่ส่ง FB/IG ได้ภายใน 7 วันหลังข้อความล่าสุดของลูกค้า (เท่ากับ meta_window_hours ของ Direct Sale)
-- ผู้ใช้ยืนยัน 2026-12-04: JST ส่งได้ในกรอบ 7 วันของ Meta (human agent) — 24 ชม. ใน 20261204120000 เป็นค่าระวังเกินไป
-- Rollback: update dsales.dsales_settings set value = '24'::jsonb where key = 'new_lead_send_window_hours';
update dsales.dsales_settings set value = '168'::jsonb where key = 'new_lead_send_window_hours';
insert into dsales.dsales_settings (key, value) values ('new_lead_send_window_hours', '168'::jsonb) on conflict (key) do nothing;
