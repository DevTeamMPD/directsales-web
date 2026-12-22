-- AI ร่างข้อความ: ตัวอย่างสำนวนของเซลล์ ให้ร่างออกมาเหมือนที่เซลล์พิมพ์เอง
-- dsales_ai_draft_style(p_lead): ประโยคฝั่งแอดมิน (ข้อความตัวอักษร 15–200 ตัว ไม่มีลิงก์) ใน 60 วันล่าสุด จากห้องแชตของลูกค้าที่เจ้าของลีดดูแล
-- (dsales_customer_base.owner_id = เจ้าของลีด; ลีดไม่มีเจ้าของ = ผู้เรียก) ไม่รวมห้องของลูกค้ารายนี้เอง (อยู่ใน context แล้ว)
-- ตัดข้อความสำเร็จรูปที่ซ้ำเกิน 2 ครั้ง, ไม่เกิน 2 ประโยคต่อห้อง, สูงสุด 20 ประโยค ใหม่สุดก่อน · สิทธิ์เหมือน dsales_ai_draft_context
-- หมายเหตุ: ห้องแชตไม่ได้บันทึกว่าแอดมินคนไหนพิมพ์ จึงเป็น "สำนวนที่ใช้กับลูกค้าของเซลล์คนนี้" ไม่ใช่ของเซลล์คนเดียวแน่นอน
-- Rollback: drop function dsales.dsales_ai_draft_style(uuid);
create or replace function dsales.dsales_ai_draft_style(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  l dsales.dsales_leads;
  v_owner uuid;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  v_owner := coalesce(l.owner_id, me);
  return coalesce((
    with msgs as (
      select cl.ms_id, left(btrim(regexp_replace(m.text, '\s+', ' ', 'g')), 200) as t, m.time
      from dsales.dsales_customer_base b
      join dsales.dsales_chat_links cl on cl.phone_normalized = b.phone_normalized
      join dsales.dsales_chat_messages_v m on m.ms_id = cl.ms_id
      where b.owner_id = v_owner and b.phone_normalized <> l.phone_normalized
        and m.time >= now() - interval '60 days' and m.dir = 'admin' and coalesce(m.fmt, 'txt') = 'txt'
        and char_length(m.text) between 15 and 200 and m.text !~* 'https?://'
    ), ranked as (
      select t, time, count(*) over (partition by t) as n, row_number() over (partition by ms_id order by time desc) as rn from msgs
    )
    select jsonb_agg(s.t order by s.mt desc)
    from (select t, max(time) as mt from ranked where n <= 2 and rn <= 2 group by t order by 2 desc limit 20) s), '[]'::jsonb);
end $$;
revoke all on function dsales.dsales_ai_draft_style(uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_style(uuid) to authenticated;
