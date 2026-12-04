-- dsales: ติดตามลูกค้าใหม่ — บันทึกการติดต่อ + ส่งข้อความผ่าน worker บนแท็บ "ลูกค้าใหม่"
-- spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md · แผน docs/superpowers/plans/2026-12-04-new-leads-follow-up.md
-- ข้อห้าม: ไม่สร้างแถว dsales_leads และไม่เขียน dsales_interactions (ค่าคอม Direct Sale) — ข้อมูลติดตามอยู่ในตารางแยก ผูก ms_id
-- 0) lock_timeout 3 วินาที: ALTER ตารางคิว/ชุดส่งที่ใช้งานอยู่ ถ้ารอ lock นานกว่านี้ให้ล้มแล้วรันใหม่ (ไม่ค้างคิวของ worker/เว็บ)
-- 1) setting new_lead_send_window_hours = 24
-- 2) คิว/ชุดส่ง: คอลัมน์ kind ('customer' = Direct Sale เดิม | 'new_lead') · เบอร์ / template / brand เป็น null ได้เฉพาะ new_lead
--    (ALTER ตารางที่ใช้งานอยู่ก่อนสร้างตารางใหม่ที่มี FK ไป auth.users — ถือ lock ตารางคิวให้สั้นที่สุด)
-- 3) ตาราง dsales_new_lead_follow / dsales_new_lead_logs (ภายใน: RLS เปิด ไม่มี policy ไม่มี grant)
-- 4) worker: claim (คำนำหน้าโหมดทดสอบไม่เป็น null เมื่อไม่มีชื่อ/เบอร์) · report (new_lead → log + follow ไม่เขียน interactions)
-- 5) Direct Sale: dsales_outreach_plan แทน {โฆษณา} ด้วยค่าว่าง · dsales_outreach_batches_mine เฉพาะ kind customer
-- 6) RPC dsales_new_lead_log / _history / _send_preview / _send (+ dsales_new_lead_send_plan ภายใน)
-- 7) scoped / list (+ p_follow) / counts (+ todo, today) — return type เปลี่ยน จึง drop แล้วสร้างใหม่ (ตัด won, rank 3 = lost/unreachable)
-- Rollback (ตามลำดับ):
--   a) drop function dsales.dsales_new_lead_send(bigint[], uuid, text, uuid), dsales.dsales_new_lead_send_preview(bigint[], uuid, text, uuid),
--        dsales.dsales_new_lead_send_plan(bigint[], uuid, text, uuid, boolean), dsales.dsales_new_lead_history(bigint),
--        dsales.dsales_new_lead_log(bigint, text, text, text, text, date, text, text[], numeric, date, uuid);
--   b) drop function dsales.dsales_new_leads_counts(text, text), dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text),
--        dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz); แล้วสร้าง 3 ตัวใหม่ตามส่วน 4) ของ 20261204110000_dsales_new_leads_stage.sql
--   c) create or replace dsales_worker_claim / dsales_worker_report / dsales_outreach_plan / dsales_outreach_batches_mine ตามไฟล์นี้
--        โดยเอาบรรทัด "-- NEW" ออกและใช้บรรทัดใน "-- OLD:" แทน (report: ลบทั้งกิ่ง elsif kind = 'new_lead')
--   d) drop table dsales.dsales_new_lead_logs; drop table dsales.dsales_new_lead_follow;
--   e) set local lock_timeout = '3s';
--      delete from dsales.dsales_outreach_queue where kind = 'new_lead'; delete from dsales.dsales_outreach_batches where kind = 'new_lead';
--      drop index dsales.dsales_outreach_queue_ms_pending_idx;
--      alter table dsales.dsales_outreach_queue drop constraint dsales_outreach_queue_shape_chk, drop constraint dsales_outreach_queue_kind_chk,
--        alter column phone_normalized set not null, drop column kind;
--        (set not null ล้มถ้ายังเหลือแถว kind = 'new_lead' — เบอร์เป็น null — ต้อง delete ด้านบนก่อน)
--      alter table dsales.dsales_outreach_batches drop constraint dsales_outreach_batches_shape_chk, drop constraint dsales_outreach_batches_kind_chk,
--        alter column template_id set not null, alter column brand set not null, drop column kind;
--        (set not null ล้มถ้ายังเหลือชุด kind = 'new_lead' ที่ไม่มี template — ต้อง delete ด้านบนก่อน)
--   f) delete from dsales.dsales_settings where key = 'new_lead_send_window_hours';

set local lock_timeout = '3s';

-- 1) ห้อง Facebook/Instagram ต้องมีข้อความลูกค้าภายในกี่ชั่วโมงจึงส่งได้ (spec ข้อ 6: เริ่ม 24 ทดสอบจริงแล้วค่อยขยายเป็น 168)
insert into dsales.dsales_settings (key, value) values ('new_lead_send_window_hours', '24'::jsonb) on conflict (key) do nothing;

-- 2) คิว/ชุดส่งเดิมรองรับห้องที่ไม่มีเบอร์ (แถวเดิมทั้งหมด = customer)
alter table dsales.dsales_outreach_queue add column if not exists kind text not null default 'customer';
alter table dsales.dsales_outreach_queue alter column phone_normalized drop not null;
alter table dsales.dsales_outreach_queue drop constraint if exists dsales_outreach_queue_kind_chk;
alter table dsales.dsales_outreach_queue add constraint dsales_outreach_queue_kind_chk check (kind in ('customer', 'new_lead'));
alter table dsales.dsales_outreach_queue drop constraint if exists dsales_outreach_queue_shape_chk;
alter table dsales.dsales_outreach_queue add constraint dsales_outreach_queue_shape_chk
  check ((kind = 'customer' and phone_normalized is not null) or (kind = 'new_lead' and lead_id is null));
-- already_queued ของลูกค้าใหม่ + คอลัมน์ queued ของรายการ หาตาม ms_id
create index if not exists dsales_outreach_queue_ms_pending_idx on dsales.dsales_outreach_queue (ms_id) where status in ('queued', 'sending');

alter table dsales.dsales_outreach_batches add column if not exists kind text not null default 'customer';
alter table dsales.dsales_outreach_batches alter column template_id drop not null, alter column brand drop not null;
alter table dsales.dsales_outreach_batches drop constraint if exists dsales_outreach_batches_kind_chk;
alter table dsales.dsales_outreach_batches add constraint dsales_outreach_batches_kind_chk check (kind in ('customer', 'new_lead'));
alter table dsales.dsales_outreach_batches drop constraint if exists dsales_outreach_batches_shape_chk;
alter table dsales.dsales_outreach_batches add constraint dsales_outreach_batches_shape_chk
  check (kind = 'new_lead' or (template_id is not null and brand is not null));

-- 3) ตารางติดตาม (ไม่มี FK ไป dsales_new_leads: ห้องหลุดจาก Segment หลัง 30 วันแต่ประวัติต้องอยู่)
create table if not exists dsales.dsales_new_lead_follow (
  ms_id bigint primary key,
  status text not null default 'new' check (status in ('new', 'following', 'callback', 'lost', 'unreachable', 'won')),
  callback_date date,
  interest text,
  closed_bills text[] not null default '{}',
  closed_amount numeric check (closed_amount is null or closed_amount >= 0),
  closed_at date,
  last_contact_at timestamptz,
  last_rep_id uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint dsales_new_lead_follow_callback_chk check (status <> 'callback' or callback_date is not null)
);
alter table dsales.dsales_new_lead_follow enable row level security;
revoke all on table dsales.dsales_new_lead_follow from public, anon, authenticated;

create table if not exists dsales.dsales_new_lead_logs (
  id uuid primary key default gen_random_uuid(),
  ms_id bigint not null,
  type text not null check (type in ('call', 'chat')),
  result text,
  note text,
  status_after text not null check (status_after in ('new', 'following', 'callback', 'lost', 'unreachable', 'won')),
  due date,
  rep_id uuid not null references auth.users (id) on delete restrict,
  logged_by uuid references auth.users (id) on delete set null,
  outreach_id uuid references dsales.dsales_outreach_queue (id) on delete set null,
  -- clock_timestamp: บันทึกหลายครั้งในธุรกรรมเดียว (test) ยังเรียงใหม่สุดก่อนได้
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists dsales_new_lead_logs_ms_idx on dsales.dsales_new_lead_logs (ms_id, created_at desc);
create index if not exists dsales_new_lead_logs_outreach_idx on dsales.dsales_new_lead_logs (outreach_id) where outreach_id is not null;
alter table dsales.dsales_new_lead_logs enable row level security;
revoke all on table dsales.dsales_new_lead_logs from public, anon, authenticated;

-- 4a) worker claim: เหมือนเดิมทุกบรรทัด ยกเว้นคำนำหน้าโหมดทดสอบ
create or replace function dsales.dsales_worker_claim(p_worker text)
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_worker_uid();
  v_interval int := coalesce((dsales.dsales_setting('worker_interval_seconds') #>> '{}')::int, 60);
  v_test boolean := coalesce((dsales.dsales_setting('outreach_test_mode') #>> '{}')::boolean, true);
  v_test_ids bigint[] := (select coalesce(array_agg(x.v::bigint order by x.n), '{}')
                          from jsonb_array_elements_text(coalesce(dsales.dsales_setting('outreach_test_ms_ids'), '[]'::jsonb))
                               with ordinality as x(v, n));
  v_line_cap int := coalesce((dsales.dsales_setting('line_monthly_cap') #>> '{}')::int, 0);
  v_line_sent int; v_id uuid; q dsales.dsales_outreach_queue;
begin
  perform pg_advisory_xact_lock(hashtext('dsales_worker_claim'));
  update dsales.dsales_outreach_queue
     set status = case when attempts >= 3 then 'failed' else 'queued' end,
         error = case when attempts >= 3 then coalesce(error, 'stale_sending') else error end,
         locked_at = null, locked_by = null
   where status = 'sending' and locked_at < now() - interval '10 minutes';
  if dsales.dsales_worker_is_standby(p_worker) then return null; end if;
  if v_test and cardinality(v_test_ids) = 0 then return null; end if;
  if exists (select 1 from dsales.dsales_outreach_queue where status = 'sending') then return null; end if;
  if v_interval > 0 and exists (select 1 from dsales.dsales_outreach_queue where sent_at > now() - make_interval(secs => v_interval)) then
    return null;
  end if;
  select count(*) into v_line_sent from dsales.dsales_outreach_queue
   where status = 'sent' and lower(provider) = 'line'
     and sent_at >= date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';

  select x.id into v_id from dsales.dsales_outreach_queue x
   where x.status = 'queued'
     and (v_line_cap <= 0 or lower(coalesce(x.provider, '')) <> 'line' or v_line_sent < v_line_cap)
   order by (select max(y.sent_at) from dsales.dsales_outreach_queue y where y.requested_by = x.requested_by) asc nulls first,
            x.enqueued_at
   limit 1
   for update skip locked;
  if v_id is null then return null; end if;

  update dsales.dsales_outreach_queue
     set status = 'sending', locked_at = now(), locked_by = left(p_worker, 100), attempts = attempts + 1,
         test_redirect = v_test, target_ms_id = case when v_test then v_test_ids[1] else ms_id end
   where id = v_id returning * into q;
  return jsonb_build_object(
    'id', q.id, 'ms_id', q.ms_id, 'target_ms_id', q.target_ms_id, 'test_redirect', q.test_redirect,
    'page', q.page, 'provider', q.provider, 'chat_name', q.chat_name,
    'message', case when q.test_redirect
                    -- OLD: then '[ทดสอบ → ' || coalesce(nullif(q.chat_name, ''), q.phone_normalized) || '] ' || q.message_text
                    then '[ทดสอบ → ' || coalesce(nullif(q.chat_name, ''), q.phone_normalized, 'ห้อง ' || q.ms_id) || '] ' || q.message_text -- NEW
                    else q.message_text end,
    'attempts', q.attempts, 'enqueued_at', q.enqueued_at, 'requested_by', q.requested_by);
end $$;

-- 4b) worker report: Direct Sale เหมือนเดิม (+ kind = 'customer') · new_lead → log + follow (ไม่แตะ dsales_interactions / dsales_leads)
create or replace function dsales.dsales_worker_report(p_id uuid, p_status text, p_error text, p_jst_msg_id text)
returns void
language plpgsql security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_worker_uid(); q dsales.dsales_outreach_queue;
        v_owner uuid; v_rep uuid; v_st text; -- NEW
begin
  if coalesce(p_status, '') not in ('sent', 'failed', 'requeue') then raise exception 'invalid_status'; end if;
  select * into q from dsales.dsales_outreach_queue where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if q.status <> 'sending' then raise exception 'invalid_state'; end if;
  if p_status = 'sent' then
    update dsales.dsales_outreach_queue set status = 'sent', sent_at = now(), jst_msg_id = left(p_jst_msg_id, 100), error = null,
           locked_at = null, locked_by = null where id = q.id;
    -- OLD: if not q.test_redirect and q.lead_id is not null then
    if not q.test_redirect and q.kind = 'customer' and q.lead_id is not null then -- NEW
      insert into dsales.dsales_interactions (lead_id, type, result, note, rep_id, outreach_id)
      values (q.lead_id, 'chat', 'ส่งข้อความผ่าน worker', left(q.message_text, 500), q.requested_by, q.id);
      update dsales.dsales_leads set status = 'following', updated_at = now() where id = q.lead_id and status = 'new';
    -- NEW: ลูกค้าใหม่ — rep = เจ้าของห้องตอนนี้ (ไม่มี = ผู้สั่งส่ง) · logged_by = ผู้สั่งส่งเมื่อไม่ใช่คนเดียวกัน · new → following
    elsif not q.test_redirect and q.kind = 'new_lead' then -- NEW
      select n.owner_id into v_owner from dsales.dsales_new_leads n where n.ms_id = q.ms_id; -- NEW
      v_rep := coalesce(v_owner, q.requested_by); -- NEW
      insert into dsales.dsales_new_lead_follow as f (ms_id, status, last_contact_at, last_rep_id, updated_at) -- NEW
      values (q.ms_id, 'following', clock_timestamp(), v_rep, now()) -- NEW
      on conflict (ms_id) do update set status = case when f.status = 'new' then 'following' else f.status end, -- NEW
        last_contact_at = excluded.last_contact_at, last_rep_id = excluded.last_rep_id, updated_at = now() -- NEW
      returning f.status into v_st; -- NEW
      insert into dsales.dsales_new_lead_logs (ms_id, type, result, note, status_after, rep_id, logged_by, outreach_id) -- NEW
      values (q.ms_id, 'chat', 'ส่งข้อความแล้ว', left(q.message_text, 500), v_st, v_rep, -- NEW
              case when q.requested_by <> v_rep then q.requested_by end, q.id); -- NEW
    end if;
  elsif p_status = 'failed' then
    update dsales.dsales_outreach_queue set status = 'failed', error = left(coalesce(p_error, 'failed'), 500),
           locked_at = null, locked_by = null where id = q.id;
  else -- requeue
    update dsales.dsales_outreach_queue
       set status = case when q.attempts >= 3 then 'failed' else 'queued' end,
           error = left(coalesce(p_error, 'retry'), 500), locked_at = null, locked_by = null
     where id = q.id;
  end if;
end $$;

-- 5a) Direct Sale plan: {โฆษณา} = ค่าว่าง (template เดียวใช้ได้ทั้งสองหน้า)
create or replace function dsales.dsales_outreach_plan(p_phones text[], p_template uuid, p_me uuid)
returns table(phone text, name text, lead_id uuid, ms_id bigint, page text, provider text, chat_name text, message text, skip text)
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  t dsales.dsales_templates; v_max int := coalesce((dsales.dsales_setting('outreach_max_batch') #>> '{}')::int, 50);
  ph text; v_skip text; v_msg text; v_product text;
  v_in_base boolean; v_base_name text; v_base_owner uuid;
  v_lead uuid; v_lead_owner uuid; v_lead_name text;
  v_ms bigint; v_page text; v_prov text; v_chat text;
  v_admin boolean := exists (select 1 from dsales.dsales_members m where m.user_id = p_me and m.role = 'admin' and m.active);
begin
  select * into t from dsales.dsales_templates where id = p_template and active;
  if not found then raise exception 'template_not_found'; end if;
  if (select count(distinct btrim(x)) from unnest(coalesce(p_phones, '{}')) x where nullif(btrim(x), '') is not null) > v_max then
    raise exception 'batch_too_large';
  end if;
  for ph in select distinct btrim(x) from unnest(coalesce(p_phones, '{}')) x where nullif(btrim(x), '') is not null loop
    v_skip := null; v_msg := null; v_ms := null; v_page := null; v_prov := null; v_chat := null;
    v_base_name := null; v_base_owner := null; v_lead := null; v_lead_owner := null; v_lead_name := null;
    select c.name, c.owner_id into v_base_name, v_base_owner from dsales.dsales_customer_base c where c.phone_normalized = ph;
    v_in_base := found;
    select x.id, x.owner_id, x.name into v_lead, v_lead_owner, v_lead_name from dsales.dsales_leads x where x.phone_normalized = ph;
    if not v_in_base and v_lead is null then v_skip := 'customer_not_found';
    elsif exists (select 1 from dsales.dsales_excluded_customers(ph)) then v_skip := 'cs_customer';
    elsif not (v_admin and v_lead_owner is not null) and v_base_owner is not null and v_base_owner <> p_me then v_skip := 'taken';
    elsif not v_admin and v_lead_owner is not null and v_lead_owner <> p_me then v_skip := 'taken';
    elsif exists (select 1 from dsales.dsales_outreach_queue q where q.phone_normalized = ph and q.status in ('queued', 'sending')) then
      v_skip := 'already_queued';
    else
      select r.ms_id, r.page, r.provider, r.chat_name, r.skip into v_ms, v_page, v_prov, v_chat, v_skip
      from dsales.dsales_outreach_room(ph, t.brand) r;
    end if;
    if v_skip is null then
      v_product := '';
      if position('{สินค้าล่าสุด}' in t.body) > 0 then
        select coalesce(p.product_name, '') into v_product from dsales.dsales_customer_purchases(ph) p order by p.txn_date desc nulls last limit 1;
      end if;
      -- OLD: v_msg := replace(replace(replace(t.body,
      -- OLD:            '{ชื่อ}', coalesce(nullif(btrim(coalesce(v_lead_name, v_base_name)), ''), '')),
      -- OLD:            '{ร้าน}', coalesce(v_page, '')),
      -- OLD:            '{สินค้าล่าสุด}', coalesce(v_product, ''));
      v_msg := replace(replace(replace(replace(t.body, -- NEW
                 '{ชื่อ}', coalesce(nullif(btrim(coalesce(v_lead_name, v_base_name)), ''), '')),
                 '{ร้าน}', coalesce(v_page, '')),
                 '{สินค้าล่าสุด}', coalesce(v_product, '')),
                 '{โฆษณา}', ''); -- NEW
    end if;
    return query select ph, coalesce(v_lead_name, v_base_name), v_lead, v_ms, v_page, v_prov, v_chat, v_msg, v_skip;
  end loop;
end $$;

-- 5b) หน้า /outreach = ชุดของ Direct Sale เท่านั้น
create or replace function dsales.dsales_outreach_batches_mine(p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_uid(); v_admin boolean := dsales.dsales_is_admin();
begin
  return coalesce((
    select jsonb_agg(row_json order by created_at desc)
    from (
      select b.created_at, jsonb_build_object(
        'id', b.id, 'created_at', b.created_at, 'brand', b.brand, 'requested_by', b.requested_by,
        'template_name', t.name, 'total', b.total, 'skipped', jsonb_array_length(b.skipped),
        'counts', (select jsonb_build_object(
                     'queued', count(*) filter (where q.status = 'queued'),
                     'sending', count(*) filter (where q.status = 'sending'),
                     'sent', count(*) filter (where q.status = 'sent'),
                     'failed', count(*) filter (where q.status = 'failed'),
                     'cancelled', count(*) filter (where q.status = 'cancelled'))
                   from dsales.dsales_outreach_queue q where q.batch_id = b.id)) as row_json
      from dsales.dsales_outreach_batches b join dsales.dsales_templates t on t.id = b.template_id
      -- OLD: where v_admin or b.requested_by = me
      where (v_admin or b.requested_by = me) and b.kind = 'customer' -- NEW
      order by b.created_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
    ) s
  ), '[]'::jsonb);
end $$;

-- 6a) บันทึกการติดต่อ (spec ข้อ 3): เจ้าของห้อง หรือหัวหน้า · view-as (p_for) = ในนามเซลล์คนนั้น และต้องเป็นห้องของเซลล์คนนั้น
create or replace function dsales.dsales_new_lead_log(
  p_ms bigint, p_type text, p_result text, p_note text, p_status text, p_callback date default null, p_interest text default null,
  p_bills text[] default null, p_amount numeric default null, p_closed_at date default null, p_for uuid default null)
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid();
  v_actor uuid := dsales.dsales_actor(p_for);
  v_as boolean := v_actor <> me;
  v_owner uuid; v_rep uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_bills text[] := array(select btrim(b) from unnest(coalesce(p_bills, '{}'::text[])) b where btrim(b) <> '');
  f dsales.dsales_new_lead_follow;
begin
  if coalesce(p_type, '') not in ('call', 'chat') then raise exception 'invalid_type'; end if;
  if coalesce(p_status, '') not in ('new', 'following', 'callback', 'lost', 'unreachable', 'won') then raise exception 'invalid_status'; end if;
  select n.owner_id into v_owner from dsales.dsales_new_leads n where n.ms_id = p_ms;
  if not found then raise exception 'not_found'; end if;
  if v_as then
    if v_owner is distinct from v_actor then raise exception 'forbidden'; end if;
  elsif not dsales.dsales_is_admin() and v_owner is distinct from me then
    raise exception 'forbidden';
  end if;
  if p_status = 'callback' and p_callback is null then raise exception 'callback_required'; end if;
  if p_status = 'lost' and v_note is null then raise exception 'note_required'; end if;
  if p_status = 'won' and p_amount is not null and p_amount < 0 then raise exception 'invalid_amount'; end if;
  v_rep := case when v_as then v_actor else coalesce(v_owner, me) end;

  insert into dsales.dsales_new_lead_follow as t (ms_id, status, callback_date, interest, closed_bills, closed_amount, closed_at,
                                                  last_contact_at, last_rep_id, updated_at)
  values (p_ms, p_status, case when p_status = 'callback' then p_callback end, nullif(btrim(coalesce(p_interest, '')), ''),
          case when p_status = 'won' then v_bills else '{}'::text[] end, case when p_status = 'won' then p_amount end,
          case when p_status = 'won' then coalesce(p_closed_at, v_today) end, clock_timestamp(), v_rep, now())
  on conflict (ms_id) do update set
    status = excluded.status, callback_date = excluded.callback_date, interest = coalesce(excluded.interest, t.interest),
    -- บันทึก won ซ้ำ (เดิม won อยู่แล้ว): ค่าที่ไม่ได้ส่งมาคงของเดิม (วันที่ปิดไม่รีเซ็ตเป็นวันนี้)
    closed_bills = case when excluded.status = 'won' and t.status = 'won' and p_bills is null then t.closed_bills else excluded.closed_bills end,
    closed_amount = case when excluded.status = 'won' and t.status = 'won' then coalesce(p_amount, t.closed_amount) else excluded.closed_amount end,
    closed_at = case when excluded.status = 'won' and t.status = 'won' and p_closed_at is null then t.closed_at else excluded.closed_at end,
    last_contact_at = excluded.last_contact_at, last_rep_id = excluded.last_rep_id, updated_at = now()
  returning * into f;

  insert into dsales.dsales_new_lead_logs (ms_id, type, result, note, status_after, due, rep_id, logged_by)
  values (p_ms, p_type, nullif(btrim(coalesce(p_result, '')), ''), v_note, p_status, f.callback_date, v_rep,
          case when v_rep <> me then me end);
  return to_jsonb(f);
end $$;
revoke all on function dsales.dsales_new_lead_log(bigint, text, text, text, text, date, text, text[], numeric, date, uuid) from public, anon;
grant execute on function dsales.dsales_new_lead_log(bigint, text, text, text, text, date, text, text[], numeric, date, uuid) to authenticated;

-- 6b) ประวัติของห้อง ใหม่สุดก่อน (เซลล์: เฉพาะห้องของตัวเอง · หัวหน้า: ทุกห้อง)
create or replace function dsales.dsales_new_lead_history(p_ms bigint)
returns table(id uuid, type text, result text, note text, status_after text, due date, rep_id uuid, rep_name text,
              logged_by uuid, logged_by_name text, outreach_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare me uuid := dsales.dsales_uid();
begin
  if not dsales.dsales_is_admin()
     and not exists (select 1 from dsales.dsales_new_leads n where n.ms_id = p_ms and n.owner_id = me) then
    raise exception 'forbidden';
  end if;
  return query
  select g.id, g.type, g.result, g.note, g.status_after, g.due, g.rep_id, rm.display_name, g.logged_by, bm.display_name, g.outreach_id, g.created_at
  from dsales.dsales_new_lead_logs g
  left join dsales.dsales_members rm on rm.user_id = g.rep_id
  left join dsales.dsales_members bm on bm.user_id = g.logged_by
  where g.ms_id = p_ms
  order by g.created_at desc, g.id
  limit 200;
end $$;
revoke all on function dsales.dsales_new_lead_history(bigint) from public, anon;
grant execute on function dsales.dsales_new_lead_history(bigint) to authenticated;

-- 6c) แผนส่ง (ภายใน): ข้อความหลังแทนค่า + เหตุผลข้าม · p_actor = เซลล์ที่ส่งในนาม · p_any = หัวหน้าที่ไม่ได้ view-as (ส่งได้ทุกห้อง)
-- ห้องที่ผู้เรียกไม่มีสิทธิ์เห็น (not_owner / not_found เมื่อไม่ใช่ p_any) คืนแค่ ms_id + skip · ไม่ใช่หัวหน้า: not_found รายงานเป็น not_owner (กันไล่เดา id)
-- ลำดับเหตุผล: not_found → not_owner → closed (won) → wrong_brand (มี template แต่คนละแบรนด์) → already_queued (คิวใดก็ได้ของห้องนี้)
--             → no_room → window_closed (ห้อง expired หรือ FB/IG ที่ลูกค้าไม่ได้ทักภายใน new_lead_send_window_hours — แบบ dsales_outreach_room)
create or replace function dsales.dsales_new_lead_send_plan(p_ms bigint[], p_template uuid, p_text text, p_actor uuid, p_any boolean)
returns table(ms_id bigint, name text, brand text, page text, provider text, chat_name text, message text, skip text)
language plpgsql stable security definer set search_path = dsales, public as $$
declare
  v_max int := coalesce((dsales.dsales_setting('outreach_max_batch') #>> '{}')::int, 50);
  v_win interval := make_interval(hours => coalesce((dsales.dsales_setting('new_lead_send_window_hours') #>> '{}')::int, 24));
  t dsales.dsales_templates; n dsales.dsales_new_leads;
  v_body text; v_id bigint; v_skip text; v_msg text;
  v_rms bigint; v_ch text; v_page text; v_cust text; v_expired boolean; v_last timestamptz;
  v_admin boolean := dsales.dsales_is_admin();
begin
  if p_template is not null then
    select * into t from dsales.dsales_templates x where x.id = p_template and x.active;
    if not found then raise exception 'template_not_found'; end if;
  end if;
  -- ข้อความที่พิมพ์ชนะ template (หน้าเว็บเติม template ลงกล่องให้แก้ แล้วส่ง template id มาเพื่อตรวจแบรนด์/เก็บใน batch)
  v_body := coalesce(nullif(btrim(coalesce(p_text, '')), ''), t.body);
  if v_body is null then raise exception 'message_required'; end if;
  if (select count(distinct x.v) from unnest(coalesce(p_ms, '{}'::bigint[])) as x(v) where x.v is not null) > v_max then
    raise exception 'batch_too_large';
  end if;
  for v_id in select distinct x.v from unnest(coalesce(p_ms, '{}'::bigint[])) as x(v) where x.v is not null order by x.v loop
    v_skip := null; v_msg := null; v_rms := null; v_ch := null; v_page := null; v_cust := null; v_expired := null; v_last := null;
    select * into n from dsales.dsales_new_leads x where x.ms_id = v_id;
    if not found then
      v_skip := 'not_found';
    elsif not p_any and n.owner_id is distinct from p_actor then
      v_skip := 'not_owner';
    elsif exists (select 1 from dsales.dsales_new_lead_follow f where f.ms_id = v_id and f.status = 'won') then
      v_skip := 'closed';
    elsif p_template is not null and n.brand is distinct from t.brand then
      v_skip := 'wrong_brand';
    elsif exists (select 1 from dsales.dsales_outreach_queue q where q.ms_id = v_id and q.status in ('queued', 'sending')) then
      v_skip := 'already_queued';
    else
      select r.ms_id, r.channel, r.page, r.customer, r.expired into v_rms, v_ch, v_page, v_cust, v_expired
      from dsales.dsales_room_of(v_id) r limit 1;
      if v_rms is null then
        v_skip := 'no_room';
      else
        select max(m.time) into v_last from dsales.dsales_chat_messages_v m where m.ms_id = v_id and m.dir = 'customer';
        if coalesce(v_expired, false)
           or (lower(coalesce(v_ch, '')) in ('facebook', 'instagram') and coalesce(v_last, n.last_customer_at) < now() - v_win) then
          v_skip := 'window_closed';
        end if;
      end if;
    end if;
    if not p_any and v_skip in ('not_found', 'not_owner') then
      return query select v_id, null::text, null::text, null::text, null::text, null::text, null::text,
                          case when v_skip = 'not_found' and v_admin then 'not_found' else 'not_owner' end;
      continue;
    end if;
    if v_skip is null then
      v_msg := replace(replace(replace(replace(v_body,
                 '{ชื่อ}', coalesce(nullif(btrim(n.name), ''), '')),
                 '{ร้าน}', coalesce(v_page, n.page, '')),
                 '{โฆษณา}', coalesce(n.ad_title, '')),
                 '{สินค้าล่าสุด}', '');
    end if;
    return query select v_id, n.name, n.brand, coalesce(v_page, n.page), coalesce(v_ch, n.channel), v_cust, v_msg, v_skip;
  end loop;
end $$;
revoke all on function dsales.dsales_new_lead_send_plan(bigint[], uuid, text, uuid, boolean) from public, anon, authenticated;

-- 6d) ตัวอย่างก่อนส่ง (ไม่เขียนอะไร) — ห้องที่ส่งได้ก่อน แล้วตาม ms_id
create or replace function dsales.dsales_new_lead_send_preview(p_ms bigint[], p_template uuid default null, p_text text default null,
                                                               p_for uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_uid(); v_actor uuid := dsales.dsales_actor(p_for);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('ms_id', p.ms_id, 'name', p.name, 'brand', p.brand, 'page', p.page, 'provider', p.provider,
                                        'chat_name', p.chat_name, 'message', p.message, 'skip', p.skip)
                     order by (p.skip is not null), p.ms_id)
    from dsales.dsales_new_lead_send_plan(p_ms, p_template, p_text, v_actor, v_actor = me and dsales.dsales_is_admin()) p
  ), '[]'::jsonb);
end $$;
revoke all on function dsales.dsales_new_lead_send_preview(bigint[], uuid, text, uuid) from public, anon;
grant execute on function dsales.dsales_new_lead_send_preview(bigint[], uuid, text, uuid) to authenticated;

-- 6e) ส่ง: batch + คิว kind new_lead (ไม่มีเบอร์ ไม่มีลีด) ข้ามตามกติกาเดียวกับ preview
--     requested_by = ผู้กด (หัวหน้าเมื่อ view-as แบบ dsales_enqueue_outreach เดิม) · ไม่มีห้องเข้าคิว = ไม่สร้าง batch
create or replace function dsales.dsales_new_lead_send(p_ms bigint[], p_template uuid default null, p_text text default null, p_for uuid default null)
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  me uuid := dsales.dsales_uid(); v_actor uuid := dsales.dsales_actor(p_for);
  v_batch uuid; v_brand text; v_n int := 0; v_skipped jsonb := '[]'::jsonb; p record;
begin
  perform pg_advisory_xact_lock(hashtext('dsales_new_lead_send')); -- กดส่งซ้อน = already_queued แทนคิวซ้ำ
  if p_template is not null then select x.brand into v_brand from dsales.dsales_templates x where x.id = p_template; end if;
  for p in select * from dsales.dsales_new_lead_send_plan(p_ms, p_template, p_text, v_actor, v_actor = me and dsales.dsales_is_admin()) x
           order by x.ms_id loop
    if p.skip is not null then
      v_skipped := v_skipped || jsonb_build_object('ms_id', p.ms_id, 'reason', p.skip);
      continue;
    end if;
    if v_batch is null then
      insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, kind) values (me, p_template, v_brand, 'new_lead')
      returning id into v_batch;
    end if;
    insert into dsales.dsales_outreach_queue (batch_id, kind, lead_id, phone_normalized, ms_id, page, provider, chat_name, message_text, requested_by)
    values (v_batch, 'new_lead', null, null, p.ms_id, p.page, p.provider, p.chat_name, p.message, me);
    v_n := v_n + 1;
  end loop;
  if v_batch is not null then
    update dsales.dsales_outreach_batches set total = v_n, skipped = v_skipped where id = v_batch;
  end if;
  return jsonb_build_object('batch_id', v_batch, 'queued', v_n, 'skipped', v_skipped);
end $$;
revoke all on function dsales.dsales_new_lead_send(bigint[], uuid, text, uuid) from public, anon;
grant execute on function dsales.dsales_new_lead_send(bigint[], uuid, text, uuid) to authenticated;

-- 7) scoped / list / counts — return type เปลี่ยน → drop แล้วสร้างใหม่
drop function if exists dsales.dsales_new_leads_counts(text, text);
drop function if exists dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text);
drop function if exists dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz);

-- เหมือน 20261204110000 + สถานะติดตาม · ตัดห้องปิดการขาย (won) · sort_rank 3 = ไม่สนใจ/ติดต่อไม่ได้ (ท้ายสุด)
-- is_today = นัดวันนี้หรือเลยนัด (เวลาไทย) · queued = มีคิวใดก็ได้ของห้องนี้รอส่ง/กำลังส่ง (ตรงกับ already_queued ของ send_plan)
create function dsales.dsales_new_leads_scoped(p_mode text, p_uid uuid, p_brand text, p_now timestamptz default now())
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer, sort_rank integer,
              follow_status text, callback_date date, interest text, last_contact_at timestamptz, last_rep_id uuid,
              queued boolean, is_closed boolean, is_today boolean)
language sql stable security definer set search_path = dsales, public as $$
  with cfg as materialized (
    select coalesce((dsales.dsales_setting('new_lead_window_days') #>> '{}')::numeric, 7) as wd,
           coalesce((dsales.dsales_setting('new_lead_urgent_days') #>> '{}')::numeric, 2) as ud,
           coalesce(dsales.dsales_setting('new_lead_window_channels'), '["Facebook", "Instagram"]'::jsonb) as ch
  )
  select n.ms_id, n.channel, n.page, n.brand, n.name, n.owner_tag, n.owner_id, n.first_customer_at, n.last_customer_at,
         n.last_customer_text, n.post_id, n.ad_title, n.stage, n.stage_tag, w.win, w.hours_left,
         floor(extract(epoch from p_now - n.last_customer_at) / 86400)::int,
         case when fs.st in ('lost', 'unreachable') then 3 when w.win = 'none' then 1 when w.win = 'expired' then 2 else 0 end,
         fs.st, f.callback_date, f.interest, f.last_contact_at, f.last_rep_id,
         exists (select 1 from dsales.dsales_outreach_queue q
                 where q.ms_id = n.ms_id and q.status in ('queued', 'sending')),
         fs.st in ('lost', 'unreachable'),
         coalesce(fs.st = 'callback' and f.callback_date <= (p_now at time zone 'Asia/Bangkok')::date, false)
  from dsales.dsales_new_leads n
  cross join cfg
  left join dsales.dsales_new_lead_follow f on f.ms_id = n.ms_id
  cross join lateral (select coalesce(f.status, 'new') as st) fs
  cross join lateral (
    select case when cfg.ch ? n.channel then cfg.wd * 24 - extract(epoch from p_now - n.last_customer_at)::numeric / 3600 end as h
  ) x
  cross join lateral (
    select case when x.h is null then 'none' when x.h <= 0 then 'expired' when x.h <= cfg.ud * 24 then 'urgent' else 'open' end as win,
           round(x.h, 1) as hours_left
  ) w
  where case p_mode when 'one' then n.owner_id = p_uid when 'none' then n.owner_id is null else true end
    and (nullif(btrim(p_brand), '') is null or n.brand = lower(btrim(p_brand)))
    and fs.st <> 'won'
$$;
revoke all on function dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz) from public, anon, authenticated;

-- p_follow: 'todo' (ยังไม่ติดต่อ) | 'today' (นัดวันนี้/เลยนัด) | 'closed' (ไม่สนใจ + ติดต่อไม่ได้) ไม่สนตัวพิมพ์ · ต่อท้าย ส่งตามชื่อ
-- ชิปเวลาตอบ (p_window) ไม่แสดงห้องที่ปิดแล้ว (lost/unreachable)
create function dsales.dsales_new_leads_list(p_owner text default 'me', p_brand text default null, p_window text default null,
                                             p_search text default null, p_limit integer default 50, p_offset integer default 0,
                                             p_stage text default null, p_follow text default null)
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer,
              follow_status text, callback_date date, interest text, last_contact_at timestamptz, last_rep_name text, queued boolean,
              total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare o record; v_q text := lower(btrim(coalesce(p_search, ''))); v_w text := nullif(btrim(p_window), '');
        v_st text := lower(nullif(btrim(p_stage), '')); v_f text := lower(nullif(btrim(p_follow), ''));
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  if v_w is not null and v_w not in ('urgent', 'expired') then raise exception 'invalid_window'; end if;
  if v_st is not null and v_st not in ('hot', 'warm', 'cold', 'none') then raise exception 'invalid_stage'; end if;
  if v_f is not null and v_f not in ('todo', 'today', 'closed') then raise exception 'invalid_follow'; end if;
  return query
  select s.ms_id, s.channel, s.page, s.brand, s.name, s.owner_tag, s.owner_id, s.first_customer_at, s.last_customer_at,
         s.last_customer_text, s.post_id, s.ad_title, s.stage, s.stage_tag, s.win, s.hours_left, s.silent_days,
         s.follow_status, s.callback_date, s.interest, s.last_contact_at, m.display_name, s.queued, count(*) over ()
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s
  left join dsales.dsales_members m on m.user_id = s.last_rep_id
  where (v_w is null or (s.win = v_w and not s.is_closed))
    and (v_st is null or (v_st = 'none' and s.stage is null) or s.stage = v_st)
    and (v_f is null or (v_f = 'todo' and s.follow_status = 'new') or (v_f = 'today' and s.is_today) or (v_f = 'closed' and s.is_closed))
    and (v_q = '' or lower(coalesce(s.name, '')) like '%' || v_q || '%')
  order by s.sort_rank,
           case when s.sort_rank = 0 then s.hours_left end asc,
           case when s.sort_rank = 1 then s.last_customer_at end asc,
           case when s.sort_rank = 2 then s.last_customer_at end desc,
           case when s.sort_rank = 3 then s.last_contact_at end desc nulls last,
           s.ms_id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer, text, text) to authenticated;

-- urgent / expired ไม่นับห้องที่ปิดแล้ว (ตรงกับชิป) · todo = ยังไม่ติดต่อ · today = นัดวันนี้หรือเลยนัด
create function dsales.dsales_new_leads_counts(p_owner text default 'me', p_brand text default null)
returns table(total bigint, urgent bigint, expired bigint, hot bigint, todo bigint, today bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
declare o record;
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  return query
  select count(*), count(*) filter (where s.win = 'urgent' and not s.is_closed), count(*) filter (where s.win = 'expired' and not s.is_closed),
         count(*) filter (where s.stage = 'hot'), count(*) filter (where s.follow_status = 'new'), count(*) filter (where s.is_today)
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s;
end $$;
revoke all on function dsales.dsales_new_leads_counts(text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_counts(text, text) to authenticated;
