-- ช่อง "บันทึกล่าสุด" ของหน้า Direct Sale: บอกว่า AI เสนอสินค้า/โปรอะไรไป และลูกค้าตอบหรือยัง
-- 1) dsales_outreach_meta (ภายใน ไม่มี grant): สิ่งที่ AI เสนอของแถวคิวที่มาจาก "AI ร่างข้อความหลายคน" (offer / promo)
--    แยกตารางเพื่อไม่ต้อง ALTER คิวที่ใช้งานอยู่
-- 2) dsales_ai_draft_send รับ offer / promo ต่อรายการ (ไม่ส่งมา = ไม่บันทึก · เว็บเวอร์ชันเดิมยังเรียกได้)
-- 3) dsales_leads_last_sent(p_leads uuid[]): ข้อความล่าสุดที่ worker ส่งจริงของแต่ละลีด (≤ 100 ลีด/ครั้ง)
--    เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด (ลีดที่ไม่มีสิทธิ์ถูกข้ามเงียบ ๆ) · ไม่นับแถวโหมดทดสอบ
--    คืน { "<lead id>": { sentAt, sentDate, ai, template, offer, promo, repliedDate } }
--    repliedDate = วันที่ลูกค้าพิมพ์ข้อความแรกในห้องเดียวกันหลังเวลาส่ง (เวลาไทย, อ่านผ่าน dsales_chat_messages_v)
-- Rollback: drop function dsales.dsales_leads_last_sent(uuid[]); รัน create or replace function dsales.dsales_ai_draft_send จาก 20261222160000 อีกครั้ง;
--           drop table dsales.dsales_outreach_meta;
create table if not exists dsales.dsales_outreach_meta (
  queue_id uuid primary key references dsales.dsales_outreach_queue (id) on delete cascade,
  offer text, promo text, created_at timestamptz not null default now()
);
alter table dsales.dsales_outreach_meta enable row level security;
revoke all on dsales.dsales_outreach_meta from public, anon, authenticated;

create or replace function dsales.dsales_ai_draft_send(p_items jsonb, p_for uuid default null) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  v_by uuid := dsales.dsales_uid(); me uuid := dsales.dsales_actor(p_for);
  v_admin boolean := dsales.dsales_is_admin();
  v_max int := coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'ai_draft_send_max'), 20);
  it jsonb; l dsales.dsales_leads; v_text text; v_skip text; v_lead uuid; v_q uuid; v_offer text; v_promo text;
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
      values (v_batch, l.id, l.phone_normalized, v_ms, v_page, v_prov, v_chat, v_text, v_by)
      returning id into v_q;
    v_offer := nullif(left(btrim(coalesce(it ->> 'offer', '')), 200), '');
    v_promo := nullif(left(btrim(coalesce(it ->> 'promo', '')), 120), '');
    if v_offer is not null or v_promo is not null then
      insert into dsales.dsales_outreach_meta (queue_id, offer, promo) values (v_q, v_offer, v_promo);
    end if;
    v_queued := v_queued + 1;
  end loop;
  update dsales.dsales_outreach_batches b set total = (select count(*) from dsales.dsales_outreach_queue q where q.batch_id = b.id)
    where b.id in (select (value #>> '{}')::uuid from jsonb_each(v_batches));
  return jsonb_build_object('batches', coalesce((select jsonb_agg(value) from jsonb_each(v_batches)), '[]'::jsonb), 'queued', v_queued, 'skipped', v_skipped);
end $$;
revoke all on function dsales.dsales_ai_draft_send(jsonb, uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_send(jsonb, uuid) to authenticated;

create or replace function dsales.dsales_leads_last_sent(p_leads uuid[]) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  v_admin boolean := dsales.dsales_is_admin();
  v_ai uuid[] := array(select nullif(value #>> '{}', '')::uuid from dsales.dsales_settings where key like 'ai_draft_template_%');
  v_out jsonb;
begin
  if coalesce(array_length(p_leads, 1), 0) > 100 then raise exception 'batch_too_large'; end if;
  select coalesce(jsonb_object_agg(x.lead_id, x.j), '{}'::jsonb) into v_out
  from (
    select l.id as lead_id, jsonb_build_object(
             'sentAt', q.sent_at,
             'sentDate', to_char(q.sent_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
             'ai', coalesce(b.template_id = any (v_ai), false),
             'template', case when b.template_id = any (v_ai) then null else t.name end,
             'offer', m.offer, 'promo', m.promo,
             'repliedDate', (select to_char(min(c.time) at time zone 'Asia/Bangkok', 'YYYY-MM-DD')
                             from dsales.dsales_chat_messages_v c
                             where c.ms_id = q.ms_id and c.dir = 'customer' and c.time > q.sent_at)) as j
    from dsales.dsales_leads l
    join lateral (
      select q.* from dsales.dsales_outreach_queue q
      where q.lead_id = l.id and q.status = 'sent' and q.kind = 'customer' and not q.test_redirect and q.sent_at is not null
      order by q.sent_at desc limit 1) q on true
    join dsales.dsales_outreach_batches b on b.id = q.batch_id
    left join dsales.dsales_templates t on t.id = b.template_id
    left join dsales.dsales_outreach_meta m on m.queue_id = q.id
    where l.id = any (coalesce(p_leads, '{}')) and (v_admin or l.owner_id = me)
  ) x;
  return v_out;
end $$;
revoke all on function dsales.dsales_leads_last_sent(uuid[]) from public, anon;
grant execute on function dsales.dsales_leads_last_sent(uuid[]) to authenticated;
