-- แท็บ "รอเซลล์ตอบ" (หน้า Direct Sale): คำถามของลูกค้าที่ AI ตอบจากข้อมูลไม่ได้ ให้เซลล์เข้ามาตอบแทน
-- 1) dsales_ai_questions (ภายใน ไม่มี grant): 1 คำถามที่เปิดอยู่ต่อลีด · สถานะ open → answered / dismissed
-- 2) dsales_ai_question_put(p_lead, p_question, p_quote): route /api/ai/lead-draft เรียกเมื่อ AI ระบุ need
-- 3) dsales_ai_questions_list(p_as, p_status): เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด (p_as = ของเซลล์คนนั้น)
-- 4) dsales_ai_question_answer(p_id, p_answer, p_dismiss): เซลล์พิมพ์คำตอบ หรือกด "ไม่ต้องตอบ"
-- 5) dsales_ai_draft_answers(p_lead): คำตอบของเซลล์ใน 60 วัน (≤ 5) ให้ AI ใช้ร่างข้อความรอบถัดไป
-- ไม่ส่งข้อความ ไม่เปลี่ยนลีด ไม่เขียน interaction
-- Rollback: drop function dsales.dsales_ai_draft_answers(uuid), dsales.dsales_ai_question_answer(uuid, text, boolean),
--   dsales.dsales_ai_questions_list(uuid, text), dsales.dsales_ai_question_put(uuid, text, text); drop table dsales.dsales_ai_questions;

create table if not exists dsales.dsales_ai_questions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references dsales.dsales_leads(id) on delete cascade,
  question text not null,
  quote text,
  status text not null default 'open' check (status in ('open', 'answered', 'dismissed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  answer text,
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz
);
create unique index if not exists dsales_ai_questions_open on dsales.dsales_ai_questions (lead_id) where status = 'open';
create index if not exists dsales_ai_questions_lead on dsales.dsales_ai_questions (lead_id, answered_at desc);
alter table dsales.dsales_ai_questions enable row level security;
revoke all on dsales.dsales_ai_questions from public, anon, authenticated;

create or replace function dsales.dsales_ai_question_put(p_lead uuid, p_question text, p_quote text default null) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  l dsales.dsales_leads;
  v_q text := left(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')), 300);
  v_id uuid;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  if v_q = '' then raise exception 'invalid_input'; end if;
  insert into dsales.dsales_ai_questions (lead_id, question, quote, created_by)
    values (l.id, v_q, nullif(left(btrim(coalesce(p_quote, '')), 600), ''), me)
  on conflict (lead_id) where status = 'open'
    do update set question = excluded.question, quote = coalesce(excluded.quote, dsales_ai_questions.quote), updated_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function dsales.dsales_ai_question_put(uuid, text, text) from public, anon;
grant execute on function dsales.dsales_ai_question_put(uuid, text, text) to authenticated;

create or replace function dsales.dsales_ai_questions_list(p_as uuid default null, p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_actor(p_as);
  v_all boolean := dsales.dsales_is_admin() and p_as is null;
  v_out jsonb;
begin
  if p_status not in ('open', 'answered') then raise exception 'invalid_input'; end if;
  select jsonb_build_object(
    'open', (select count(*) from dsales.dsales_ai_questions q join dsales.dsales_leads l on l.id = q.lead_id
             where q.status = 'open' and (v_all or l.owner_id = me)),
    'rows', coalesce((select jsonb_agg(x.j order by x.ord desc) from (
      select coalesce(q.answered_at, q.updated_at) as ord, jsonb_build_object(
        'id', q.id, 'leadId', l.id, 'name', l.name, 'brand', l.brand, 'ownerId', l.owner_id,
        'ownerName', (select m.display_name from dsales.dsales_members m where m.user_id = l.owner_id),
        'question', q.question, 'quote', q.quote, 'status', q.status,
        'askedDate', to_char(q.updated_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
        'answer', q.answer,
        'answeredDate', to_char(q.answered_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
        'answeredBy', (select m.display_name from dsales.dsales_members m where m.user_id = q.answered_by)) as j
      from dsales.dsales_ai_questions q join dsales.dsales_leads l on l.id = q.lead_id
      where q.status = p_status and (v_all or l.owner_id = me)
      order by coalesce(q.answered_at, q.updated_at) desc limit 200) x), '[]'::jsonb)) into v_out;
  return v_out;
end $$;
revoke all on function dsales.dsales_ai_questions_list(uuid, text) from public, anon;
grant execute on function dsales.dsales_ai_questions_list(uuid, text) to authenticated;

create or replace function dsales.dsales_ai_question_answer(p_id uuid, p_answer text, p_dismiss boolean default false) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  q dsales.dsales_ai_questions;
  v_a text := left(btrim(coalesce(p_answer, '')), 1000);
begin
  select * into q from dsales.dsales_ai_questions where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin()
     and not exists (select 1 from dsales.dsales_leads l where l.id = q.lead_id and l.owner_id = me) then raise exception 'forbidden'; end if;
  if q.status <> 'open' then raise exception 'invalid_state'; end if;
  if coalesce(p_dismiss, false) then
    update dsales.dsales_ai_questions set status = 'dismissed', answered_by = me, answered_at = now() where id = q.id;
  else
    if v_a = '' then raise exception 'invalid_input'; end if;
    update dsales.dsales_ai_questions set status = 'answered', answer = v_a, answered_by = me, answered_at = now() where id = q.id;
  end if;
  return jsonb_build_object('id', q.id, 'leadId', q.lead_id);
end $$;
revoke all on function dsales.dsales_ai_question_answer(uuid, text, boolean) from public, anon;
grant execute on function dsales.dsales_ai_question_answer(uuid, text, boolean) to authenticated;

create or replace function dsales.dsales_ai_draft_answers(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  l dsales.dsales_leads;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('question', x.question, 'answer', x.answer,
                                    'at', to_char(x.answered_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD')) order by x.answered_at desc)
                   from (select q.question, q.answer, q.answered_at from dsales.dsales_ai_questions q
                         where q.lead_id = l.id and q.status = 'answered' and q.answered_at > now() - interval '60 days'
                         order by q.answered_at desc limit 5) x), '[]'::jsonb);
end $$;
revoke all on function dsales.dsales_ai_draft_answers(uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_answers(uuid) to authenticated;
