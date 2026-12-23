-- แท็บ "ลูกค้ารอคำตอบ" (หน้า Direct Sale): ลีดที่ข้อความล่าสุดในห้องแชตเป็นของลูกค้า และยังไม่มีแอดมินตอบหลังจากนั้น
-- dsales_leads_waiting(p_as): เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีดที่มีเจ้าของ (p_as = ของเซลล์คนนั้น) · ไม่นับลีดที่ปิดการขายแล้ว
--   ดูข้อความล่าสุดของทุกห้องที่ผูกกับเบอร์ (dsales_chat_links) ไม่นับข้อความระบบ / error / ตอบอัตโนมัติ
--   เฉพาะที่ลูกค้าพิมพ์ภายใน waiting_reply_max_days (60) วัน · อ่านอย่างเดียว ไม่ใช้ AI
-- Rollback: drop function dsales.dsales_leads_waiting(uuid); delete from dsales.dsales_settings where key = 'waiting_reply_max_days';

insert into dsales.dsales_settings (key, value) values ('waiting_reply_max_days', '60'::jsonb) on conflict (key) do nothing;

create or replace function dsales.dsales_leads_waiting(p_as uuid default null) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_actor(p_as);
  v_all boolean := dsales.dsales_is_admin() and p_as is null;
  v_days int := coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'waiting_reply_max_days'), 60);
  v_off interval := coalesce((select (value #>> '{}')::interval from dsales.dsales_settings where key = 'chat_tz_offset'), interval '0');
  v_out jsonb;
begin
  select coalesce(jsonb_object_agg(x.lead_id, x.j), '{}'::jsonb) into v_out
  from (
    select l.id as lead_id, jsonb_build_object(
             'at', to_char((m.time - v_off) at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'),
             'date', to_char((m.time - v_off) at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
             'text', left(dsales.dsales_ai_msg_text(m.fmt, m.text), 200)) as j
    from dsales.dsales_leads l
    join lateral (
      select im.time, im.dir, im.fmt, im.text
      from dsales.dsales_chat_links cl join public.iim_messages im on im.ms_id = cl.ms_id
      where cl.phone_normalized = l.phone_normalized and im.fmt not in ('system', 'error', 'autoreply')
      order by im.time desc limit 1) m on true
    where l.owner_id is not null and l.status <> 'won' and (v_all or l.owner_id = me)
      and m.dir = 'customer' and (m.time - v_off) > now() - make_interval(days => v_days)
  ) x;
  return v_out;
end $$;
revoke all on function dsales.dsales_leads_waiting(uuid) from public, anon;
grant execute on function dsales.dsales_leads_waiting(uuid) to authenticated;
