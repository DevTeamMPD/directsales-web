-- AI ร่างข้อความตามลูกค้าเก่า (ปุ่ม "AI ร่างข้อความ" ในป๊อปอัปลูกค้า หน้า Direct Sale)
-- 1) dsales_ai_drafts (ภายใน ไม่มี grant): ประวัติร่าง + ใช้นับเพดานต่อวัน (setting ai_draft_daily_limit = 300)
-- 2) dsales_ai_draft_context(p_lead): ข้อมูลที่ AI อ่านของลีด 1 ราย — เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด
--    แชต 40 ข้อความล่าสุด, บันทึก 10 รายการ, ประวัติซื้อ, กลุ่ม RFM + แนวทางของกลุ่ม, ข้อมูลสมาชิก CDP ของแบรนด์เดียวกับลีด
--    (วันที่สมัคร แต้ม ติดตาม LINE เดือนเกิด ลูก (Bebeplay) / สัตว์เลี้ยง (Hosttail)) — อ่านอย่างเดียว ไม่แก้ schema อื่น
--    สมาชิกที่ถอนความยินยอม personal_data ไม่ส่งข้อมูล CDP ให้ AI
-- 3) dsales_ai_draft_save(p_lead, p_result, p_usage): บันทึกร่างที่ AI ตอบ (ไม่เปลี่ยนสถานะลีด ไม่เขียน interaction ไม่ส่งข้อความ)
-- Rollback: drop function dsales.dsales_ai_draft_save(uuid, jsonb, jsonb), dsales.dsales_ai_draft_context(uuid);
--   drop table dsales.dsales_ai_drafts; delete from dsales.dsales_settings where key = 'ai_draft_daily_limit';

create table if not exists dsales.dsales_ai_drafts (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references dsales.dsales_leads(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  tone text,
  summary jsonb not null default '[]'::jsonb,
  draft text not null default '',
  reason text,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0
);
create index if not exists dsales_ai_drafts_created on dsales.dsales_ai_drafts (created_at desc);
create index if not exists dsales_ai_drafts_lead on dsales.dsales_ai_drafts (lead_id, created_at desc);
alter table dsales.dsales_ai_drafts enable row level security;
revoke all on dsales.dsales_ai_drafts from public, anon, authenticated;
insert into dsales.dsales_settings (key, value) values ('ai_draft_daily_limit', '300'::jsonb) on conflict (key) do nothing;

create or replace function dsales.dsales_ai_draft_context(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_limit int := coalesce((select (value #>> '{}')::int from dsales.dsales_settings where key = 'ai_draft_daily_limit'), 300);
  l dsales.dsales_leads;
  b dsales.dsales_customer_base;
  g dsales.dsales_rfm_segments;
  v_member uuid;
  v_cdp jsonb;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  if (select count(*) from dsales.dsales_ai_drafts where created_at >= (v_today::timestamp at time zone 'Asia/Bangkok')) >= v_limit then
    raise exception 'ai_draft_daily_limit';
  end if;
  select * into b from dsales.dsales_customer_base where phone_normalized = l.phone_normalized;
  select * into g from dsales.dsales_rfm_segments where key = b.rfm;

  -- สมาชิก CDP ของแบรนด์เดียวกับลีด (เบอร์เทียบแบบไม่สนเลข 0 นำหน้า) · ไม่ใช้เมื่อถอนความยินยอมข้อมูลส่วนบุคคล
  select m.id into v_member
  from cdp.members m join cdp.member_brands mb on mb.member_id = m.id and mb.brand_id = l.brand
  where m.status = 'active' and not coalesce(m.is_test, false) and m.deleted_at is null
    and ltrim(regexp_replace(coalesce(m.phone, ''), '\D', '', 'g'), '0') = ltrim(l.phone_normalized, '0')
    and not exists (select 1 from cdp.member_consents_current c
                    where c.member_id = m.id and c.brand_id = mb.brand_id and c.consent_type = 'personal_data' and not c.granted)
  order by mb.registered_at limit 1;
  if v_member is not null then
    select jsonb_build_object(
      'memberSince', to_char(mb.registered_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
      'points', (select coalesce(sum(p.points), 0) from cdp.point_ledger p where p.member_id = m.id and p.brand_id = mb.brand_id),
      'lineFollowed', coalesce(mb.line_followed, false),
      'birthMonth', extract(month from m.birth_date)::int,
      'children', case when l.brand = 'bebeplay' then coalesce((
          select jsonb_agg(jsonb_build_object('nickname', left(coalesce(c.nickname, ''), 40), 'birth', c.birth_date,
                                              'due', coalesce(c.is_due_date, false), 'gender', c.gender) order by c.sort_order)
          from cdp.bebeplay_children c where c.member_id = m.id), '[]'::jsonb) else '[]'::jsonb end,
      'pets', case when l.brand = 'hosttail' then coalesce((
          select jsonb_agg(jsonb_build_object('name', left(coalesce(p.name, ''), 40), 'species', s.name_th,
                                              'breed', coalesce(br.name_th, p.breed_other), 'birth', p.birth_date, 'weightKg', p.weight_kg)
                           order by p.created_at)
          from cdp.hosttail_pets p left join cdp.pet_species s on s.id = p.species_id left join cdp.pet_breeds br on br.id = p.breed_id
          where p.member_id = m.id), '[]'::jsonb) else '[]'::jsonb end)
    into v_cdp
    from cdp.members m join cdp.member_brands mb on mb.member_id = m.id and mb.brand_id = l.brand
    where m.id = v_member;
  end if;

  return jsonb_build_object(
    'id', l.id, 'name', l.name, 'chatName', l.chat_name, 'brand', l.brand, 'status', l.status, 'callback', l.callback_date,
    'interest', l.interest, 'noCall', coalesce(l.no_call, false), 'today', v_today,
    'dsSince', to_char(l.ds_since at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'),
    'rfm', case when b.phone_normalized is null then null else jsonb_build_object(
      'key', b.rfm, 'orders', b.order_count, 'dormantDays', b.dormant_days, 'lastOrder', b.last_order_date, 'ltv', b.ltv,
      'tone', g.tone, 'behavior', g.behavior, 'action', g.action, 'noOutreach', coalesce(g.no_outreach, false)) end,
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'at', to_char(i.created_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'type', i.type,
               'result', i.result, 'note', left(coalesce(i.note, ''), 300), 'due', i.due) order by i.created_at)
      from (select * from dsales.dsales_interactions where lead_id = l.id and type in ('call', 'chat')
            order by created_at desc limit 10) i), '[]'::jsonb),
    'buys', coalesce((
      select jsonb_agg(jsonb_build_object('date', p.txn_date, 'product', left(coalesce(p.product_name, p.sku, ''), 80),
                                          'amount', coalesce(p.amount, p.estimated_amount)) order by p.txn_date desc)
      from (select * from public.lendi_purchase_lines where phone = l.phone_normalized
            order by txn_date desc nulls last limit 10) p), '[]'::jsonb),
    'chat', coalesce((
      select jsonb_agg(jsonb_build_object(
               'at', to_char(c.time at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'),
               'who', case when c.dir = 'customer' then 'ลูกค้า' else 'แอดมิน' end,
               'text', dsales.dsales_ai_msg_text(c.fmt, c.text)) order by c.time)
      from (select m.time, m.dir, m.fmt, m.text
            from dsales.dsales_chat_links cl join dsales.dsales_chat_messages_v m on m.ms_id = cl.ms_id
            where cl.phone_normalized = l.phone_normalized and m.time >= now() - interval '365 days'
            order by m.time desc limit 40) c), '[]'::jsonb),
    'cdp', v_cdp);
end $$;
revoke all on function dsales.dsales_ai_draft_context(uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_context(uuid) to authenticated;

create or replace function dsales.dsales_ai_draft_save(p_lead uuid, p_result jsonb, p_usage jsonb) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  l dsales.dsales_leads;
  v_id uuid;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_result) <> 'object' or nullif(btrim(p_result ->> 'draft'), '') is null then raise exception 'invalid_input'; end if;
  insert into dsales.dsales_ai_drafts (lead_id, created_by, tone, summary, draft, reason, model, input_tokens, output_tokens)
    values (l.id, me, left(p_result ->> 'tone', 40),
            case when jsonb_typeof(p_result -> 'summary') = 'array' then p_result -> 'summary' else '[]'::jsonb end,
            left(p_result ->> 'draft', 2000), left(p_result ->> 'reason', 600), left(p_usage ->> 'model', 80),
            coalesce((p_usage ->> 'input_tokens')::int, 0), coalesce((p_usage ->> 'output_tokens')::int, 0))
    returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function dsales.dsales_ai_draft_save(uuid, jsonb, jsonb) from public, anon;
grant execute on function dsales.dsales_ai_draft_save(uuid, jsonb, jsonb) to authenticated;
