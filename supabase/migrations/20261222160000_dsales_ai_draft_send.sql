-- AI ร่างข้อความหลายคน → "ส่งที่ตรวจแล้วเข้าคิว": เข้าคิว JST worker เดิมด้วยข้อความรายคนที่เซลล์ตรวจแล้ว
-- 1) template ภายในแบรนด์ละ 1 ตัว "AI ร่างข้อความ (รายคน)" (ปิดใช้ — ไม่ขึ้นใน popup ส่งข้อความ) ให้ชุดส่งของ AI มี template_id
--    ตามเงื่อนไขเดิมของ dsales_outreach_batches และแสดงในหน้า /outreach ได้โดยไม่ต้องแก้ฟังก์ชันอื่น · id เก็บใน setting ai_draft_template_<brand>
-- 2) setting ai_draft_send_max = 20 (จำนวนสูงสุดต่อครั้ง)
-- 3) dsales_ai_draft_send(p_items jsonb, p_for uuid default null): p_items = [{ "lead": uuid, "text": "ข้อความ" }]
--    ตรวจต่อรายการเหมือนส่งเป็นชุดเดิม: เจ้าของลีด (เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีดที่มีเจ้าของ), cs_customer, already_queued,
--    ห้องแชต/กรอบเวลา/เพดาน LINE ผ่าน dsales_outreach_room · เพิ่ม: invalid_text (ว่าง/เกิน 2,000), open_slot (ยังมีช่อง [ ... ] ไม่ได้เติม),
--    not_owned (ลีดไม่มีเจ้าของ), not_found · ชุดส่งแยกตามแบรนด์ · worker ส่ง message_text ของแถวตามเดิม (รวมโหมดทดสอบ / บันทึก interaction ตอนส่งสำเร็จ)
-- Rollback: drop function dsales.dsales_ai_draft_send(jsonb, uuid); delete from dsales.dsales_settings where key like 'ai_draft_template_%' or key = 'ai_draft_send_max';
--   (template ภายใน 2 ตัวลบได้เมื่อไม่มีชุดส่งอ้างถึง)
do $$
declare b text; v_id uuid; v_by uuid;
begin
  select user_id into v_by from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  foreach b in array array['bebeplay', 'hosttail'] loop
    if not exists (select 1 from dsales.dsales_settings where key = 'ai_draft_template_' || b) then
      insert into dsales.dsales_templates (brand, name, body, active, created_by, audience)
        values (b, 'AI ร่างข้อความ (รายคน)', 'ข้อความที่ AI ร่างให้ลูกค้าแต่ละคนและเซลล์ตรวจแล้ว — template ภายในของระบบ อย่าแก้หรือเปิดใช้', false, v_by, array['customer'])
        returning id into v_id;
      insert into dsales.dsales_settings (key, value) values ('ai_draft_template_' || b, to_jsonb(v_id::text));
    end if;
  end loop;
end $$;
insert into dsales.dsales_settings (key, value) values ('ai_draft_send_max', '20'::jsonb) on conflict (key) do nothing;

create or replace function dsales.dsales_ai_draft_send(p_items jsonb, p_for uuid default null) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  v_by uuid := dsales.dsales_uid(); me uuid := dsales.dsales_actor(p_for);
  v_admin boolean := dsales.dsales_is_admin();
  v_max int := coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'ai_draft_send_max'), 20);
  it jsonb; l dsales.dsales_leads; v_text text; v_skip text; v_lead uuid;
  v_ms bigint; v_page text; v_prov text; v_chat text;
  v_tpl uuid; v_batch uuid; v_batches jsonb := '{}'::jsonb;
  v_skipped jsonb := '[]'::jsonb; v_queued int := 0; v_seen uuid[] := '{}';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_items) > v_max then raise exception 'batch_too_large'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    v_skip := null; v_ms := null; v_page := null; v_prov := null; v_chat := null;
    begin v_lead := nullif(it ->> 'lead', '')::uuid; exception when others then v_lead := null; end;
    v_text := btrim(coalesce(it ->> 'text', ''));
    select * into l from dsales.dsales_leads where id = v_lead;
    if not found then
      v_skipped := v_skipped || jsonb_build_object('lead', it ->> 'lead', 'reason', 'not_found'); continue;
    end if;
    if l.id = any(v_seen) then continue; end if;
    v_seen := v_seen || l.id;
    if l.owner_id is null then v_skip := 'not_owned';
    elsif not v_admin and l.owner_id <> me then v_skip := 'taken';
    elsif v_text = '' or length(v_text) > 2000 then v_skip := 'invalid_text';
    elsif v_text ~ '\[[^\[\]\n]{1,40}\]' then v_skip := 'open_slot';
    elsif exists (select 1 from dsales.dsales_excluded_customers(l.phone_normalized)) then v_skip := 'cs_customer';
    elsif exists (select 1 from dsales.dsales_outreach_queue q where q.phone_normalized = l.phone_normalized and q.status in ('queued', 'sending')) then
      v_skip := 'already_queued';
    else
      select r.ms_id, r.page, r.provider, r.chat_name, r.skip into v_ms, v_page, v_prov, v_chat, v_skip
      from dsales.dsales_outreach_room(l.phone_normalized, l.brand) r;
      if v_skip is null and v_ms is null then v_skip := 'no_chat_room'; end if;
    end if;
    if v_skip is not null then
      v_skipped := v_skipped || jsonb_build_object('lead', l.id, 'reason', v_skip); continue;
    end if;
    v_batch := nullif(v_batches ->> l.brand, '')::uuid;
    if v_batch is null then
      select nullif(value #>> '{}', '')::uuid into v_tpl from dsales.dsales_settings where key = 'ai_draft_template_' || l.brand;
      if v_tpl is null then raise exception 'template_not_found'; end if;
      insert into dsales.dsales_outreach_batches (requested_by, template_id, brand) values (v_by, v_tpl, l.brand) returning id into v_batch;
      v_batches := v_batches || jsonb_build_object(l.brand, v_batch);
    end if;
    insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, page, provider, chat_name, message_text, requested_by)
      values (v_batch, l.id, l.phone_normalized, v_ms, v_page, v_prov, v_chat, v_text, v_by);
    v_queued := v_queued + 1;
  end loop;
  update dsales.dsales_outreach_batches b set total = (select count(*) from dsales.dsales_outreach_queue q where q.batch_id = b.id)
    where b.id in (select (value #>> '{}')::uuid from jsonb_each(v_batches));
  return jsonb_build_object('batches', coalesce((select jsonb_agg(value) from jsonb_each(v_batches)), '[]'::jsonb), 'queued', v_queued, 'skipped', v_skipped);
end $$;
revoke all on function dsales.dsales_ai_draft_send(jsonb, uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_send(jsonb, uuid) to authenticated;
