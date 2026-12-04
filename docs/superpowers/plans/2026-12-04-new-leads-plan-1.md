# ลูกค้าใหม่ (แผน 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** แท็บ "ลูกค้าใหม่" ในหน้า `/mine` แสดงห้องแชตที่ลูกค้าทักมาแต่ยังไม่มี order พร้อมนาฬิกา 7 วันนับจากข้อความล่าสุดของลูกค้า (กรอบตอบของ Meta)

**Architecture:** ตารางภายใน `dsales.dsales_new_leads` สรุปจาก `public.iim_sessions` / `iim_messages` แบบ incremental ทุก 30 นาที (cron) · สถานะนาฬิกา (`open` / `urgent` / `expired` / `none`) คำนวณตอนอ่านใน SQL ฟังก์ชันเดียว (`dsales_new_leads_scoped`) ที่ทั้ง list และ counts ใช้ · เว็บแค่จัดรูปข้อความป้าย · หน้าเว็บเป็น component ใหม่ `NewLeadsPanel` ไม่แตะ `BasePage`

**Tech Stack:** Supabase Postgres (plpgsql, pg_cron) ผ่าน MCP · Next.js 15 / React 19 / TypeScript strict · Vitest · Playwright

**Spec:** `docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md` (ส่วน 3, 4-แผน 1, 5-แผน 1, 6, 7)

**ทำงานใน worktree:** `C:\Claude Ai\Directsale\directsales-web-newleads` (branch `feat/new-leads`) — `node_modules` ยังไม่มี: Task 0 ทำ junction ไปที่ checkout หลัก

**กฎของ repo ที่ต้องทำตาม (จาก `CLAUDE.md`):** ลำดับ migration = test ล้มก่อน → dry run ในธุรกรรมเดียว → `apply_migration` → test ผ่าน → regression ทีละไฟล์ · RPC ใหม่ `security definer` + `set search_path = dsales, public` + `dsales_uid()` + revoke/grant · ตารางภายในห้าม grant · ข้อความบนจอภาษาไทย · สีจาก `styles/tokens.css` เท่านั้น · commit อังกฤษ conventional + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ผู้เขียน `DevTeamMPD <dev@mpdgroup.co>` · ห้าม push/merge โดยไม่ถาม

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `supabase/migrations/20261204100000_dsales_new_leads.sql` | settings, ตาราง, refresh, RPC, cron |
| Create `supabase/tests/34_new_leads.sql` | SQL test ของทั้งหมดข้างบน |
| Modify `lib/api/types.ts` | `NewLeadWindow`, `NewLeadRowJson`, `NewLeadCountsJson` |
| Modify `lib/api/rpc.ts` | `getNewLeads`, `getNewLeadCounts` |
| Create `lib/domain/newLeads.ts` + `newLeads.test.ts` | map แถว, ป้ายนาฬิกา, owner param, แท็บใน URL, ตัวกรองโหมด fixture |
| Create `lib/fixtures/newLeads.ts` | ข้อมูลตัวอย่างลีดใหม่ (โหมด fixture) |
| Modify `lib/fixtures/load.ts`, `lib/state/reducer.ts` | ส่ง `newLeadsDemo` เข้า state |
| Create `components/newLeads/NewLeadsPanel.tsx` | รายการลีดใหม่ (ชิป, ค้นหา, ตัวกรอง, ตาราง/การ์ด, หน้า) |
| Create `components/newLeads/MineTabs.tsx` | สวิตช์ ลูกค้าเก่า / ลูกค้าใหม่ ของ `/mine` |
| Modify `app/(app)/mine/page.tsx` | ใช้ `MineTabs` |
| Modify `styles/app.css` | `.mine-tabs`, `.nl-win`, `.nl-cards` |
| Create `e2e/new-leads.spec.ts`, Modify `e2e/mobile-fit.spec.ts` | e2e |
| Modify `CLAUDE.md`, `docs/DATABASE.md` | เอกสาร |

---

### Task 0: เตรียม worktree

**Files:** ไม่มี

- [ ] **Step 1: ทำ junction `node_modules`**

```powershell
cmd /c mklink /J "C:\Claude Ai\Directsale\directsales-web-newleads\node_modules" "C:\Claude Ai\Directsale\directsales-web\node_modules"
```

- [ ] **Step 2: ตรวจว่า test เดิมผ่านบน main**

Run (ใน worktree): `npm test`
Expected: Vitest ผ่านทั้งหมด (ถ้า `node_modules` ของ checkout หลักเก่ากว่า `package.json` ของ main ให้หยุดและบอกผู้ใช้ — ห้าม `npm install` ใน checkout หลัก เพราะ session อื่นใช้อยู่)

- [ ] **Step 3: copy `.env.local`** จาก `C:\Claude Ai\Directsale\directsales-web\.env.local` มาไว้ใน worktree (ไม่ commit; อยู่ใน `.gitignore` แล้ว)

---

### Task 1: SQL test (ต้องล้มก่อน)

**Files:**
- Create: `supabase/tests/34_new_leads.sql`

ข้อมูลทดสอบสร้างในธุรกรรมแล้ว rollback: ห้องปลอม `ms_id` ติดลบ (ไม่ชนห้องจริง) ใน `public.iim_sessions` / `public.iim_messages` (ใส่แถวในธุรกรรมที่ rollback เท่านั้น ไม่แก้ schema) · `iim_messages.time` เก็บเวลาไทยแปะ UTC = เวลาจริง + 7 ชม. จึงบวก `interval '7 hours'` ทุกแถว

- [ ] **Step 1: เขียน test**

```sql
begin;
-- Segment "ลูกค้าใหม่" (20261204100000). Rolled back.
-- ห้องปลอม ms_id ติดลบ:
--  -9101 FB  ทักเมื่อ 1 วัน, tag Admin_ZZT (ผูก s1), มีข้อความโฆษณา (params escape เพี้ยน) → open, owner s1, post/ad_title
--  -9102 FB  ทักเมื่อ 6 วัน, ไม่มี tag                      → urgent, owner null
--  -9103 FB  ทักเมื่อ 8 วัน, ไม่มี tag                      → expired
--  -9104 Line ทักเมื่อ 10 วัน, tag Admin_ZZT                → none, silent_days 10
--  -9105 Line ทักเมื่อ 31 วัน                               → ไม่เข้า (เกิน 30 วัน)
--  -9106 Shopee ทักเมื่อ 1 วัน                              → ไม่เข้า (ช่องทาง)
--  -9107 FB  ทักเมื่อ 1 วัน, tag ปิดการขาย                  → ไม่เข้า
--  -9108 FB  ทักเมื่อ 1 วัน, tag CS_ทดสอบ                   → ไม่เข้า (prefix CS_)
--  -9109 FB  ทักเมื่อ 1 วัน, ผูกเบอร์ที่มี order             → ไม่เข้า
--  -9110 FB  แอดมินส่งอย่างเดียว ลูกค้าไม่เคยพิมพ์          → ไม่เข้า
create temp table _r (k text, v text) on commit drop;
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_ok boolean; v_n bigint; c record; r record; v_at timestamptz; j jsonb;
  ad text := '{"simple":"[ข้อมูลในระบบ]","functionName":"open_ad","params":"{\"ad_title\":\"VDO ทดสอบ\",\"post_id\":\"999000111\",\"photo_url\":\"[link]\"}"}';
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select user_id into v_s1 from dsales.dsales_members where role <> 'admin' and active order by created_at limit 1;
  select user_id into v_s2 from dsales.dsales_members where role <> 'admin' and active and user_id <> v_s1 order by created_at limit 1;
  assert v_admin is not null and v_s1 is not null and v_s2 is not null, 'need 1 admin + 2 sales members';
  update dsales.dsales_members set jst_tags = jst_tags || array['Admin_ZZT'] where user_id = v_s1;
  -- รอบก่อน = 1 นาทีที่แล้ว → ห้องที่ fetched_at = now() เป็น candidate
  insert into dsales.dsales_settings (key, value) values ('new_leads_refreshed_at', to_jsonb(now() - interval '1 minute'))
    on conflict (key) do update set value = excluded.value;

  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9101, 'ZZ ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[{"text":"Admin_ZZT","color":"blue"},{"text":"Ad response","color":"grey"}]', now() + interval '7 hours', now()),
    (-9102, 'ZZ ลูกค้า 2', 'Facebook', 'Host Tail', '[]', now() + interval '7 hours', now()),
    (-9103, 'ZZ ลูกค้า 3', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9104, 'ZZ ลูกค้า 4', 'Line', 'Bebeplayofficial', '[{"text":"Admin_ZZT","color":"blue"}]', now() + interval '7 hours', now()),
    (-9105, 'ZZ ลูกค้า 5', 'Line', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9106, 'ZZ ลูกค้า 6', 'Shopee', 'SH_bebeplay', '[]', now() + interval '7 hours', now()),
    (-9107, 'ZZ ลูกค้า 7', 'Facebook', 'Bebeplayofficial', '[{"text":"ปิดการขาย","color":"red"}]', now() + interval '7 hours', now()),
    (-9108, 'ZZ ลูกค้า 8', 'Facebook', 'Bebeplayofficial', '[{"text":"CS_ทดสอบ","color":"red"}]', now() + interval '7 hours', now()),
    (-9109, 'ZZ ลูกค้า 9', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9110, 'ZZ ลูกค้า 10', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now());
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-91011, -9101, now() - interval '2 days' + interval '7 hours', 'customer', 'system', ad),
    (-91012, -9101, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'สนใจคอก Homie ค่ะ'),
    (-91013, -9101, now() - interval '1 day' + interval '7 hours' + interval '5 minutes', 'admin', 'txt', 'ได้เลยค่ะ'),
    (-91021, -9102, now() - interval '6 days' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (-91031, -9103, now() - interval '8 days' + interval '7 hours', 'customer', 'txt', 'ขอดูรูป'),
    (-91041, -9104, now() - interval '10 days' + interval '7 hours', 'customer', 'txt', 'สอบถามค่ะ'),
    (-91051, -9105, now() - interval '31 days' + interval '7 hours', 'customer', 'txt', 'เก่ามาก'),
    (-91061, -9106, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'shopee'),
    (-91071, -9107, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'โอนแล้ว'),
    (-91081, -9108, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ของเสีย'),
    (-91091, -9109, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ซื้อซ้ำ'),
    (-91101, -9110, now() - interval '1 day' + interval '7 hours', 'admin', 'txt', 'โปรใหม่ค่ะ');
  insert into dsales.dsales_customer_base (phone_normalized, name, order_count, dormant_days, last_order_date)
    values ('0899999341', 'ZZ มี order', 2, 40, current_date - 40);
  insert into dsales.dsales_chat_links (ms_id, phone_normalized, method, evidence, confidence)
    values (-9109, '0899999341', 'name', 'test', 'high');

  -- 1) refresh รอบแรก
  j := dsales.dsales_refresh_new_leads();
  insert into _r values ('refresh1', j::text);
  assert (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id < 0) = array[-9101, -9102, -9103, -9104]::bigint[],
         format('only 4 test rooms qualify, got %s', (select array_agg(ms_id order by ms_id desc) from dsales.dsales_new_leads where ms_id < 0));
  select * into c from dsales.dsales_new_leads where ms_id = -9101;
  assert c.owner_tag = 'Admin_ZZT' and c.owner_id = v_s1, format('owner from tag, got %s / %s', c.owner_tag, c.owner_id);
  assert c.channel = 'Facebook' and c.brand = 'bebeplay' and c.name = 'ZZ ลูกค้า 1', format('room fields, got %s %s %s', c.channel, c.brand, c.name);
  assert c.post_id = '999000111' and c.ad_title = 'VDO ทดสอบ', format('ad from escaped params, got %s / %s', c.post_id, c.ad_title);
  assert c.last_customer_text = 'สนใจคอก Homie ค่ะ', format('last customer text, got %s', c.last_customer_text);
  assert abs(extract(epoch from (now() - interval '1 day') - c.last_customer_at)) < 5, format('last_customer_at -7h corrected, got %s', c.last_customer_at);
  assert abs(extract(epoch from (now() - interval '2 days') - c.first_customer_at)) < 5, format('first_customer_at, got %s', c.first_customer_at);
  assert (select brand from dsales.dsales_new_leads where ms_id = -9102) = 'hosttail', 'page Host Tail → hosttail';

  -- 2) รอบที่สองไม่มีอะไรเปลี่ยน → ไม่เขียนทับ (refreshed_at เดิม)
  v_at := c.refreshed_at;
  perform pg_sleep(0.01);
  j := dsales.dsales_refresh_new_leads();
  assert (select refreshed_at from dsales.dsales_new_leads where ms_id = -9101) = v_at, 'unchanged row not rewritten';

  -- 3) ติด tag ปิดการขายทีหลัง → ออกจาก Segment
  update public.iim_sessions set tags = '[{"text":"ปิดการขาย","color":"red"}]', fetched_at = now() where ms_id = -9103;
  j := dsales.dsales_refresh_new_leads();
  assert not exists (select 1 from dsales.dsales_new_leads where ms_id = -9103), 'closed tag removes the room';
  update public.iim_sessions set tags = '[]', fetched_at = now() where ms_id = -9103;
  j := dsales.dsales_refresh_new_leads();
  assert exists (select 1 from dsales.dsales_new_leads where ms_id = -9103), 'room comes back when the tag is removed';

  -- 4) RPC: สถานะนาฬิกาและสิทธิ์
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  select * into r from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า', 50, 0) x where x.ms_id = -9101;
  assert r.win = 'open' and r.hours_left between 143 and 145, format('9101 open ~144h left, got %s %s', r.win, r.hours_left);
  assert (select count(*) from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า', 50, 0)) = 2, 'sales sees own 2 rooms (9101, 9104)';
  select * into r from dsales.dsales_new_leads_list('me', null, null, 'ZZ ลูกค้า 4', 50, 0);
  assert r.win = 'none' and r.hours_left is null and r.silent_days = 10, format('line room: none / 10 days, got %s %s %s', r.win, r.hours_left, r.silent_days);
  v_ok := false;
  begin perform dsales.dsales_new_leads_list('all', null, null, null, 1, 0); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot list all';
  v_ok := false;
  begin perform dsales.dsales_new_leads_list(v_s2::text, null, null, null, 1, 0); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot list another rep';

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select array_agg(x.ms_id order by x.ms_id desc) from dsales.dsales_new_leads_list('none', null, null, 'ZZ ลูกค้า', 50, 0) x) = array[-9102, -9103]::bigint[],
         'admin: untagged rooms';
  select * into r from dsales.dsales_new_leads_list('none', null, 'urgent', 'ZZ ลูกค้า', 50, 0);
  assert r.ms_id = -9102 and r.win = 'urgent' and r.hours_left between 23 and 25, format('6 days → urgent ~24h, got %s %s %s', r.ms_id, r.win, r.hours_left);
  select * into r from dsales.dsales_new_leads_list('none', null, 'expired', 'ZZ ลูกค้า', 50, 0);
  assert r.ms_id = -9103 and r.win = 'expired', format('8 days → expired, got %s %s', r.ms_id, r.win);
  assert (select count(*) from dsales.dsales_new_leads_list(v_s1::text, null, null, 'ZZ ลูกค้า', 50, 0)) = 2, 'admin views s1';
  assert (select count(*) from dsales.dsales_new_leads_list('all', 'hosttail', null, 'ZZ ลูกค้า', 50, 0)) = 1, 'brand filter';
  -- ลำดับ: open/urgent ตามเวลาที่เหลือน้อยก่อน → none → expired
  assert (select array_agg(x.ms_id) from dsales.dsales_new_leads_list('all', null, null, 'ZZ ลูกค้า', 50, 0) x) = array[-9102, -9101, -9104, -9103]::bigint[],
         format('sort order, got %s', (select array_agg(x.ms_id) from dsales.dsales_new_leads_list('all', null, null, 'ZZ ลูกค้า', 50, 0) x));
  select max(x.total_count) into v_n from dsales.dsales_new_leads_list('all', null, null, null, 1, 0) x;
  select * into r from dsales.dsales_new_leads_counts('all', null);
  assert r.total = v_n and r.urgent >= 1 and r.expired >= 1, format('counts match list total %s, got %s/%s/%s', v_n, r.total, r.urgent, r.expired);
  reset role;
  insert into _r values ('all_total', v_n::text);
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 34_new_leads' from _r;
rollback;
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: MCP `execute_sql` (`project_id = nroyacasuchqniaiuirk`) ด้วยเนื้อไฟล์ทั้งไฟล์
Expected: ERROR `function dsales.dsales_refresh_new_leads() does not exist` (ถ้า error เป็นอย่างอื่น เช่นคอลัมน์ `iim_sessions` ที่ไม่ได้ใส่เป็น `not null` → แก้ test ให้ใส่ค่าคอลัมน์นั้นก่อน แล้วรันใหม่จนล้มด้วยเหตุผลที่ถูก)

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/34_new_leads.sql
git commit -m "test(db): new-lead segment refresh, clock and access"
```

---

### Task 2: Migration

**Files:**
- Create: `supabase/migrations/20261204100000_dsales_new_leads.sql`

- [ ] **Step 1: เขียน migration**

```sql
-- dsales: Segment "ลูกค้าใหม่" — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order ที่ระบบรู้จัก + นาฬิกา 7 วันของ Meta
-- spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md · plan docs/superpowers/plans/2026-12-04-new-leads-plan-1.md
-- 1) settings  2) ตาราง dsales_new_leads (ภายใน)  3) dsales_new_lead_out (ห้องที่ไม่นับ)  4) dsales_refresh_new_leads (incremental)
-- 5) dsales_new_leads_scoped (ภายใน: สถานะนาฬิกา)  6) RPC list / counts  7) cron ทุก 30 นาที + refresh ครั้งแรก
-- Rollback: select cron.unschedule('dsales-refresh-new-leads');
--   drop function dsales.dsales_new_leads_counts(text, text); drop function dsales.dsales_new_leads_list(text, text, text, text, integer, integer);
--   drop function dsales.dsales_new_lead_owner(text); drop function dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz);
--   drop function dsales.dsales_refresh_new_leads(); drop function dsales.dsales_new_lead_out(bigint, text[], text[]);
--   drop table dsales.dsales_new_leads;
--   delete from dsales.dsales_settings where key in ('new_lead_channels', 'new_lead_window_channels', 'new_lead_window_days',
--     'new_lead_urgent_days', 'new_lead_max_days', 'new_lead_closed_tags', 'new_leads_refreshed_at');

-- 1)
insert into dsales.dsales_settings (key, value) values
  ('new_lead_channels', '["Facebook", "Instagram", "Line", "TikTok", "WebChat"]'::jsonb),
  ('new_lead_window_channels', '["Facebook", "Instagram"]'::jsonb),
  ('new_lead_window_days', '7'::jsonb),
  ('new_lead_urgent_days', '2'::jsonb),
  ('new_lead_max_days', '30'::jsonb),
  ('new_lead_closed_tags', '["ปิดการขาย"]'::jsonb)
on conflict (key) do nothing;

-- 2)
create table if not exists dsales.dsales_new_leads (
  ms_id bigint primary key,
  channel text not null,
  page text,
  brand text,                          -- จาก setting page_brand_map (null = เพจนอกแบรนด์)
  name text,
  owner_tag text,                      -- tag Admin_* ตัวแรกของห้อง
  owner_id uuid references auth.users(id) on delete set null,
  first_customer_at timestamptz not null,
  last_customer_at timestamptz not null,
  last_customer_text text,
  post_id text,                        -- โพสต์โฆษณาล่าสุดที่ลูกค้าทักมา
  ad_title text,
  refreshed_at timestamptz not null default now()
);
create index if not exists dsales_new_leads_owner_idx on dsales.dsales_new_leads (owner_id, last_customer_at);
alter table dsales.dsales_new_leads enable row level security;
revoke all on table dsales.dsales_new_leads from public, anon, authenticated;

-- 3) ห้องที่ไม่นับเป็นลีดใหม่ (tag ปิดการขาย / tag CS ตาม excluded_room_tags + prefix / ผูกเบอร์ที่มี order)
--    p_tags, p_pre = ตัวพิมพ์เล็ก ตัดช่องว่างแล้ว
create or replace function dsales.dsales_new_lead_out(p_ms bigint, p_tags text[], p_pre text[])
returns boolean
language sql stable security definer set search_path = dsales, public as $$
  select exists (
    select 1 from public.iim_sessions s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.tags) = 'array' then s.tags else '[]'::jsonb end) e
    where s.ms_id = p_ms
      and (lower(btrim(e.value ->> 'text')) = any (p_tags)
           or exists (select 1 from unnest(p_pre) p where left(lower(btrim(e.value ->> 'text')), length(p)) = p))
  ) or exists (
    select 1 from dsales.dsales_chat_links cl
    join dsales.dsales_customer_base b on b.phone_normalized = cl.phone_normalized
    where cl.ms_id = p_ms and coalesce(b.order_count, 0) > 0
  )
$$;
revoke all on function dsales.dsales_new_lead_out(bigint, text[], text[]) from public, anon, authenticated;

-- 4) สรุปลีดใหม่ (ภายใน · cron) — candidate = ห้องที่ตัวอัปเดต iim ดึงมาตั้งแต่รอบก่อน (fetched_at, เผื่อ 1 ชม.)
--    แถวเดิมทั้งหมดตรวจเงื่อนไขออกและเจ้าของใหม่ทุกรอบ (ตาราง ≤ ~10k แถว) · เขียนเฉพาะแถวที่เปลี่ยน
create or replace function dsales.dsales_refresh_new_leads()
returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare
  v_start timestamptz := clock_timestamp();
  v_since timestamptz := coalesce((dsales.dsales_setting('new_leads_refreshed_at') #>> '{}')::timestamptz, '-infinity'::timestamptz);
  v_max int := coalesce((dsales.dsales_setting('new_lead_max_days') #>> '{}')::int, 30);
  v_off interval := coalesce((dsales.dsales_setting('chat_tz_offset') #>> '{}')::interval, interval '7 hours');
  v_from timestamptz := now() - make_interval(days => v_max);
  v_ch text[] := array(select jsonb_array_elements_text(coalesce(dsales.dsales_setting('new_lead_channels'), '[]'::jsonb)));
  v_tags text[] := array(
    select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('excluded_room_tags'), '[]'::jsonb)) t
    union select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('new_lead_closed_tags'), '[]'::jsonb)) t);
  v_pre text[] := array(select lower(btrim(t)) from jsonb_array_elements_text(coalesce(dsales.dsales_setting('excluded_room_tag_prefixes'), '[]'::jsonb)) t
                        where btrim(t) <> '');
  v_cand int; v_up int; v_del int; v_own int;
begin
  if not pg_try_advisory_xact_lock(hashtext('dsales_refresh_new_leads')) then
    return jsonb_build_object('skipped', true);
  end if;

  drop table if exists _nl_cand; -- เรียกซ้ำในธุรกรรมเดียวได้ (SQL test เรียก 4 ครั้ง)
  create temp table _nl_cand on commit drop as
    select s.ms_id from public.iim_sessions s
    where s.channel = any (v_ch) and s.last_time - v_off >= v_from
      and (v_since = '-infinity'::timestamptz or s.fetched_at >= v_since - interval '1 hour');
  get diagnostics v_cand = row_count;

  with msg as (
    select m.ms_id,
           min(m.time) filter (where m.dir = 'customer') as first_at,
           max(m.time) filter (where m.dir = 'customer') as last_at
    from dsales.dsales_chat_messages_v m
    where m.ms_id in (select ms_id from _nl_cand)
    group by m.ms_id
  ),
  pmap as (
    select lower(b.key) as brand, jsonb_array_elements_text(b.value) as page
    from jsonb_each(coalesce(dsales.dsales_setting('page_brand_map'), '{}'::jsonb)) b
  ),
  tagmap as (
    select distinct on (lower(t.tag)) lower(t.tag) as tag, m.user_id
    from dsales.dsales_members m cross join unnest(m.jst_tags) as t(tag)
    where m.active
    order by lower(t.tag), m.user_id
  ),
  src as (
    select s.ms_id, s.channel, s.page, (select pm.brand from pmap pm where pm.page = s.page limit 1) as brand, s.customer as name,
           tg.tag as owner_tag, tm.user_id as owner_id, g.first_at, g.last_at, lt.text as last_text, ad.post_id, ad.ad_title
    from _nl_cand c
    join public.iim_sessions s on s.ms_id = c.ms_id
    join msg g on g.ms_id = c.ms_id
    left join lateral (
      select e.value ->> 'text' as tag
      from jsonb_array_elements(case when jsonb_typeof(s.tags) = 'array' then s.tags else '[]'::jsonb end) with ordinality as e(value, ord)
      where e.value ->> 'text' ilike 'admin\_%'
      order by e.ord limit 1
    ) tg on true
    left join tagmap tm on tm.tag = lower(tg.tag)
    left join lateral (
      select left(m.text, 200) as text from dsales.dsales_chat_messages_v m
      where m.ms_id = c.ms_id and m.dir = 'customer' and m.fmt = 'txt'
      order by m.time desc, m.id desc limit 1
    ) lt on true
    left join lateral (
      select substring(m.text from 'post_id\\+":\\+"([0-9_]+)') as post_id,
             substring(m.text from 'ad_title\\+":\\+"([^"\\]*)') as ad_title
      from dsales.dsales_chat_messages_v m
      where m.ms_id = c.ms_id and m.fmt = 'system' and m.text like '%open\_ad%'
      order by m.time desc, m.id desc limit 1
    ) ad on true
    where g.last_at is not null and g.last_at >= v_from
      and not dsales.dsales_new_lead_out(s.ms_id, v_tags, v_pre)
  )
  insert into dsales.dsales_new_leads as t (ms_id, channel, page, brand, name, owner_tag, owner_id, first_customer_at, last_customer_at,
                                             last_customer_text, post_id, ad_title, refreshed_at)
  select ms_id, channel, page, brand, name, owner_tag, owner_id, first_at, last_at, last_text, post_id, ad_title, now() from src
  on conflict (ms_id) do update set
    channel = excluded.channel, page = excluded.page, brand = excluded.brand, name = excluded.name, owner_tag = excluded.owner_tag,
    owner_id = excluded.owner_id, first_customer_at = excluded.first_customer_at, last_customer_at = excluded.last_customer_at,
    last_customer_text = excluded.last_customer_text, post_id = excluded.post_id, ad_title = excluded.ad_title, refreshed_at = now()
  where (t.channel, t.page, t.brand, t.name, t.owner_tag, t.owner_id, t.first_customer_at, t.last_customer_at, t.last_customer_text, t.post_id, t.ad_title)
        is distinct from
        (excluded.channel, excluded.page, excluded.brand, excluded.name, excluded.owner_tag, excluded.owner_id, excluded.first_customer_at,
         excluded.last_customer_at, excluded.last_customer_text, excluded.post_id, excluded.ad_title);
  get diagnostics v_up = row_count;

  delete from dsales.dsales_new_leads n
  where n.last_customer_at < v_from or dsales.dsales_new_lead_out(n.ms_id, v_tags, v_pre);
  get diagnostics v_del = row_count;

  -- หัวหน้าเปลี่ยนการผูก tag ↔ เซลล์ → เจ้าของของแถวเดิมตามทันในรอบนี้
  with tagmap as (
    select distinct on (lower(t.tag)) lower(t.tag) as tag, m.user_id
    from dsales.dsales_members m cross join unnest(m.jst_tags) as t(tag)
    where m.active
    order by lower(t.tag), m.user_id
  )
  update dsales.dsales_new_leads n set owner_id = x.user_id, refreshed_at = now()
  from (select n2.ms_id, tm.user_id from dsales.dsales_new_leads n2 left join tagmap tm on tm.tag = lower(n2.owner_tag)) x
  where x.ms_id = n.ms_id and n.owner_id is distinct from x.user_id;
  get diagnostics v_own = row_count;

  insert into dsales.dsales_settings (key, value, updated_at) values ('new_leads_refreshed_at', to_jsonb(v_start), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('candidates', v_cand, 'upserted', v_up, 'deleted', v_del, 'owner_changed', v_own,
                            'ms', round(extract(epoch from clock_timestamp() - v_start) * 1000));
end $$;
revoke all on function dsales.dsales_refresh_new_leads() from public, anon, authenticated;

-- 5) แถวตามขอบเขต + สถานะนาฬิกา (ภายใน) — ที่เดียวที่คำนวณ open / urgent / expired / none
--    p_mode: 'one' (owner_id = p_uid) | 'none' (ไม่มีเจ้าของ) | 'all'
create or replace function dsales.dsales_new_leads_scoped(p_mode text, p_uid uuid, p_brand text, p_now timestamptz default now())
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              win text, hours_left numeric, silent_days integer, sort_rank integer)
language sql stable security definer set search_path = dsales, public as $$
  with cfg as (
    select coalesce((dsales.dsales_setting('new_lead_window_days') #>> '{}')::numeric, 7) as wd,
           coalesce((dsales.dsales_setting('new_lead_urgent_days') #>> '{}')::numeric, 2) as ud,
           coalesce(dsales.dsales_setting('new_lead_window_channels'), '["Facebook", "Instagram"]'::jsonb) as ch
  )
  select n.ms_id, n.channel, n.page, n.brand, n.name, n.owner_tag, n.owner_id, n.first_customer_at, n.last_customer_at,
         n.last_customer_text, n.post_id, n.ad_title, w.win, w.hours_left,
         floor(extract(epoch from p_now - n.last_customer_at) / 86400)::int,
         case w.win when 'none' then 1 when 'expired' then 2 else 0 end
  from dsales.dsales_new_leads n
  cross join cfg
  cross join lateral (
    select case when cfg.ch ? n.channel then cfg.wd * 24 - extract(epoch from p_now - n.last_customer_at)::numeric / 3600 end as h
  ) x
  cross join lateral (
    select case when x.h is null then 'none' when x.h <= 0 then 'expired' when x.h <= cfg.ud * 24 then 'urgent' else 'open' end as win,
           round(x.h, 1) as hours_left
  ) w
  where case p_mode when 'one' then n.owner_id = p_uid when 'none' then n.owner_id is null else true end
    and (nullif(btrim(p_brand), '') is null or n.brand = lower(btrim(p_brand)))
$$;
revoke all on function dsales.dsales_new_leads_scoped(text, uuid, text, timestamptz) from public, anon, authenticated;

-- 6) ขอบเขตที่ผู้เรียกขอ (ภายใน): 'me' (ค่าเริ่ม) | 'all' / 'none' (หัวหน้า) | uuid ของสมาชิก (ตัวเอง หรือหัวหน้าดูแทนเซลล์)
create or replace function dsales.dsales_new_lead_owner(p_owner text)
returns table(mode text, uid uuid)
language plpgsql stable security definer set search_path = dsales, public as $$
declare v_me uuid := dsales.dsales_uid(); v_o text := coalesce(nullif(btrim(p_owner), ''), 'me'); v_u uuid;
begin
  if v_o = 'me' then return query select 'one'::text, v_me; return; end if;
  if v_o in ('all', 'none') then
    if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
    return query select v_o, null::uuid; return;
  end if;
  begin v_u := v_o::uuid; exception when invalid_text_representation then raise exception 'invalid_owner'; end;
  return query select 'one'::text, dsales.dsales_actor(v_u);
end $$;
revoke all on function dsales.dsales_new_lead_owner(text) from public, anon, authenticated;

create or replace function dsales.dsales_new_leads_list(p_owner text default 'me', p_brand text default null, p_window text default null,
                                                       p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              win text, hours_left numeric, silent_days integer, total_count bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare o record; v_q text := lower(btrim(coalesce(p_search, ''))); v_w text := nullif(btrim(p_window), '');
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  if v_w is not null and v_w not in ('urgent', 'expired') then raise exception 'invalid_window'; end if;
  return query
  select s.ms_id, s.channel, s.page, s.brand, s.name, s.owner_tag, s.owner_id, s.first_customer_at, s.last_customer_at,
         s.last_customer_text, s.post_id, s.ad_title, s.win, s.hours_left, s.silent_days, count(*) over ()
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s
  where (v_w is null or s.win = v_w)
    and (v_q = '' or lower(coalesce(s.name, '')) like '%' || v_q || '%')
  order by s.sort_rank,
           case when s.sort_rank = 0 then s.hours_left end asc,
           case when s.sort_rank = 1 then s.last_customer_at end asc,
           case when s.sort_rank = 2 then s.last_customer_at end desc,
           s.ms_id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer) from public, anon;
grant execute on function dsales.dsales_new_leads_list(text, text, text, text, integer, integer) to authenticated;

create or replace function dsales.dsales_new_leads_counts(p_owner text default 'me', p_brand text default null)
returns table(total bigint, urgent bigint, expired bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
declare o record;
begin
  select * into o from dsales.dsales_new_lead_owner(p_owner);
  return query
  select count(*), count(*) filter (where s.win = 'urgent'), count(*) filter (where s.win = 'expired')
  from dsales.dsales_new_leads_scoped(o.mode, o.uid, p_brand) s;
end $$;
revoke all on function dsales.dsales_new_leads_counts(text, text) from public, anon;
grant execute on function dsales.dsales_new_leads_counts(text, text) to authenticated;

-- 7) cron ทุก 30 นาที (นาทีที่ 15 / 45 หลังรอบอัปเดต iim) + สรุปครั้งแรก
select cron.schedule('dsales-refresh-new-leads', '15,45 * * * *', $cron$select dsales.dsales_refresh_new_leads()$cron$);
select dsales.dsales_refresh_new_leads();
```

- [ ] **Step 2: Dry run (ธุรกรรมเดียว rollback)**

Run: MCP `execute_sql` ด้วย `begin;` + migration ทั้งไฟล์ **ยกเว้นบรรทัด `select cron.schedule(...)`** (cron ไม่อยู่ในธุรกรรม) + เนื้อ test 34 (ตัด `begin;` / `rollback;` ของ test ออก) + `rollback;`
Expected: แถวผลลัพธ์ `... | OK 34_new_leads` · ดู `refresh1` → `ms` ของ refresh ครั้งแรก (ทั้ง 30 วัน) และรอบที่ 2–3 (incremental)
- ถ้า test ล้ม → แก้ migration หรือ test แล้ว dry run ใหม่
- **ถ้า refresh ครั้งแรกเกิน ~60 วินาที** หรือรอบ incremental เกิน 2 วินาที → หยุด รายงานตัวเลขให้ผู้ใช้ (spec ข้อ 4: เกินเป้าให้ลดเป็นทุกชั่วโมง)

- [ ] **Step 3: ขออนุญาตผู้ใช้ก่อน apply** — บอกว่าจะสร้างตาราง/ฟังก์ชันใน `dsales` + cron ใหม่ทุก 30 นาที (เวลาที่วัดได้จาก Step 2) แล้วรอคำตอบ "ได้"

- [ ] **Step 4: Apply**

MCP `apply_migration` (`project_id = "nroyacasuchqniaiuirk"`, `name = "dsales_new_leads"`, query = ไฟล์ทั้งไฟล์)

- [ ] **Step 5: test หลัง apply + regression**

Run: `execute_sql` ไฟล์ `34_new_leads.sql` → `OK 34_new_leads` · แล้วทีละไฟล์ (1 ไฟล์ / 1 ครั้ง): `20_exclude_cs_b2b.sql`, `23_admin_view_as.sql`, `32_rfm_config.sql` → ผ่านทุกไฟล์ (ไม่รัน 04/04b)
ตรวจ cron: `select jobname, schedule from cron.job where jobname = 'dsales-refresh-new-leads';` → 1 แถว `15,45 * * * *`
ตรวจข้อมูลจริง: `select count(*), count(owner_id), count(post_id) from dsales.dsales_new_leads;` → จดตัวเลขไว้รายงานผู้ใช้

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261204100000_dsales_new_leads.sql
git commit -m "feat(db): new-lead segment table, 30-min refresh and list/count RPCs"
```

---

### Task 3: Types + RPC wrappers

**Files:**
- Modify: `lib/api/types.ts` (ท้ายไฟล์)
- Modify: `lib/api/rpc.ts` (import จาก `./types` และหมวดใหม่ท้ายไฟล์)

- [ ] **Step 1: เพิ่ม type ท้าย `lib/api/types.ts`**

```ts
/* ---------- ลูกค้าใหม่ (dsales_new_leads_list / _counts) ---------- */
/** open = ยังตอบทาง Meta ได้ · urgent = เหลือ ≤ 2 วัน · expired = เลย 7 วัน · none = ช่องทางไม่มีกรอบ (LINE ฯลฯ) */
export type NewLeadWindow = 'open' | 'urgent' | 'expired' | 'none';
export interface NewLeadRowJson {
  ms_id: number | string; channel: string; page: string | null; brand: string | null; name: string | null;
  owner_tag: string | null; owner_id: string | null; first_customer_at: string; last_customer_at: string;
  last_customer_text: string | null; post_id: string | null; ad_title: string | null;
  win: NewLeadWindow; hours_left: number | string | null; silent_days: number; total_count: number | string;
}
export interface NewLeadCountsJson { total: number | string; urgent: number | string; expired: number | string }
```

- [ ] **Step 2: เพิ่ม wrapper ท้าย `lib/api/rpc.ts`** และเพิ่ม `NewLeadCountsJson, NewLeadRowJson` ในรายการ import type จาก `./types`

```ts
/* ---------- ลูกค้าใหม่ ---------- */
/** owner: 'me' | 'all' | 'none' | uuid ของเซลล์ (หัวหน้า) — ดู ownerParam ใน lib/domain/newLeads.ts */
export const getNewLeads = (o: { owner: string; brand: string | null; window: string; search: string; offset: number }) =>
  call<NewLeadRowJson[]>('dsales_new_leads_list', {
    p_owner: o.owner, p_brand: o.brand || null, p_window: o.window || null, p_search: o.search.trim() || null, p_limit: PAGE, p_offset: o.offset,
  });
export async function getNewLeadCounts(owner: string, brand: string | null): Promise<NewLeadCountsJson | null> {
  const rows = await call<NewLeadCountsJson[]>('dsales_new_leads_counts', { p_owner: owner, p_brand: brand || null });
  return rows?.[0] ?? null;
}
```

- [ ] **Step 3: ตรวจ type**

Run: `npm run typecheck`
Expected: ไม่มี error

- [ ] **Step 4: Commit**

```bash
git add lib/api/types.ts lib/api/rpc.ts
git commit -m "feat(web): RPC wrappers for the new-lead list and counts"
```

---

### Task 4: Domain `lib/domain/newLeads.ts` (TDD)

**Files:**
- Create: `lib/domain/newLeads.test.ts`
- Create: `lib/domain/newLeads.ts`

- [ ] **Step 1: เขียน test**

```ts
import { describe, expect, it } from 'vitest';
import type { NewLeadRowJson } from '@/lib/api/types';
import {
  demoNewLeads, mapNewLead, mapNewLeadCounts, mineTabFromSearch, mineTabSearch, ownerParam, windowLabel,
} from './newLeads';

const row = (o: Partial<NewLeadRowJson>): NewLeadRowJson => ({
  ms_id: 1, channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', name: 'ลูกค้า', owner_tag: null, owner_id: null,
  first_customer_at: '2026-11-03T10:00:00+07:00', last_customer_at: '2026-11-03T10:00:00+07:00', last_customer_text: 'สนใจค่ะ',
  post_id: null, ad_title: null, win: 'open', hours_left: 140, silent_days: 1, total_count: 1, ...o,
});

describe('mapNewLead', () => {
  it('maps a row and the channel platform', () => {
    const l = mapNewLead(row({ ms_id: '77', hours_left: '23.5', channel: 'Line', name: null }));
    expect(l).toMatchObject({ msId: '77', platform: 'line', hoursLeft: 23.5, name: 'ไม่ระบุชื่อ', lastText: 'สนใจค่ะ' });
  });
  it('unknown channel → other', () => {
    expect(mapNewLead(row({ channel: 'WebChat' })).platform).toBe('website');
    expect(mapNewLead(row({ channel: 'Xyz' })).platform).toBe('other');
  });
});

describe('mapNewLeadCounts', () => {
  it('numbers from strings, null → zeros', () => {
    expect(mapNewLeadCounts({ total: '5', urgent: 2, expired: '1' })).toEqual({ total: 5, urgent: 2, expired: 1 });
    expect(mapNewLeadCounts(null)).toEqual({ total: 0, urgent: 0, expired: 0 });
  });
});

describe('windowLabel', () => {
  it('open → days left (floor)', () => {
    expect(windowLabel({ win: 'open', hoursLeft: 100, silentDays: 2 })).toEqual({ text: 'เหลือ 4 วัน', tone: 'ok' });
  });
  it('urgent ≥ 24h → days, < 24h → hours (at least 1)', () => {
    expect(windowLabel({ win: 'urgent', hoursLeft: 47.9, silentDays: 5 })).toEqual({ text: 'เหลือ 1 วัน', tone: 'urgent' });
    expect(windowLabel({ win: 'urgent', hoursLeft: 5.7, silentDays: 6 })).toEqual({ text: 'เหลือ 5 ชม.', tone: 'urgent' });
    expect(windowLabel({ win: 'urgent', hoursLeft: 0.2, silentDays: 6 })).toEqual({ text: 'เหลือ 1 ชม.', tone: 'urgent' });
  });
  it('expired and no-window channels', () => {
    expect(windowLabel({ win: 'expired', hoursLeft: -20, silentDays: 8 })).toEqual({ text: 'หลุดกรอบ', tone: 'expired' });
    expect(windowLabel({ win: 'none', hoursLeft: null, silentDays: 10 })).toEqual({ text: 'เงียบ 10 วัน', tone: 'muted' });
    expect(windowLabel({ win: 'none', hoursLeft: null, silentDays: 0 })).toEqual({ text: 'ทักวันนี้', tone: 'muted' });
  });
});

describe('ownerParam', () => {
  it('view-as wins, then admin pick, else me', () => {
    expect(ownerParam({ isAdmin: true, forUser: 'u1', pick: 'all' })).toBe('u1');
    expect(ownerParam({ isAdmin: true, forUser: null, pick: 'none' })).toBe('none');
    expect(ownerParam({ isAdmin: true, forUser: null, pick: '' })).toBe('me');
    expect(ownerParam({ isAdmin: false, forUser: null, pick: 'all' })).toBe('me');
  });
});

describe('mine tab in the URL', () => {
  it('reads ?tab=new, anything else = old', () => {
    expect(mineTabFromSearch('?tab=new')).toBe('new');
    expect(mineTabFromSearch('?rfm=Lost')).toBe('old');
    expect(mineTabFromSearch('')).toBe('old');
  });
  it('new tab = ?tab=new only, old tab = empty (BasePage owns its own query)', () => {
    expect(mineTabSearch('new')).toBe('?tab=new');
    expect(mineTabSearch('old')).toBe('');
  });
});

describe('demoNewLeads (โหมด fixture)', () => {
  const rows = [
    row({ ms_id: 1, owner_id: 'r4', win: 'open', hours_left: 100, name: 'ก' }),
    row({ ms_id: 2, owner_id: 'r4', win: 'urgent', hours_left: 10, name: 'ข' }),
    row({ ms_id: 3, owner_id: 'r1', win: 'expired', hours_left: -5, last_customer_at: '2026-10-27T10:00:00+07:00', name: 'ค' }),
    row({ ms_id: 4, owner_id: null, channel: 'Line', win: 'none', hours_left: null, last_customer_at: '2026-10-25T10:00:00+07:00', name: 'ง', brand: 'hosttail' }),
    row({ ms_id: 5, owner_id: null, win: 'expired', hours_left: -30, last_customer_at: '2026-10-26T10:00:00+07:00', name: 'จ' }),
  ];
  const base = { meId: 'r4', brand: null, window: '', q: '', page: 0 };
  it('me = own rows, sorted by time left', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'me' }).rows.map((r) => r.msId)).toEqual(['2', '1']);
  });
  it('all: open/urgent by hours, then none, then expired newest first', () => {
    const r = demoNewLeads(rows, { ...base, owner: 'all' });
    expect(r.rows.map((x) => x.msId)).toEqual(['2', '1', '4', '3', '5']);
    expect(r.total).toBe(5);
    expect(r.counts).toEqual({ total: 5, urgent: 1, expired: 2 });
  });
  it('none / rep id / window / brand / search', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'none' }).rows.map((x) => x.msId)).toEqual(['4', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'r1' }).rows.map((x) => x.msId)).toEqual(['3']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'expired' }).rows.map((x) => x.msId)).toEqual(['3', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', brand: 'hosttail' }).rows.map((x) => x.msId)).toEqual(['4']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', q: 'ค' }).rows.map((x) => x.msId)).toEqual(['3']);
  });
  it('counts ignore the window filter (chips show every bucket)', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'urgent' }).counts).toEqual({ total: 5, urgent: 1, expired: 2 });
  });
});
```

- [ ] **Step 2: รันให้ล้ม**

Run: `npx vitest run lib/domain/newLeads.test.ts`
Expected: FAIL — `Failed to resolve import "./newLeads"`

- [ ] **Step 3: เขียน `lib/domain/newLeads.ts`**

```ts
import type { NewLeadCountsJson, NewLeadRowJson, NewLeadWindow } from '@/lib/api/types';
import { PAGE, type Platform } from '@/lib/constants';

// ลูกค้าใหม่ (แท็บใน /mine) — สถานะนาฬิกามาจาก SQL (dsales_new_leads_scoped) ฝั่งเว็บแค่จัดรูปข้อความ
// spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md ข้อ 3

export interface NewLead {
  msId: string; channel: string; platform: Platform; page: string; brand: string | null; name: string;
  ownerTag: string | null; ownerId: string | null; lastAt: string; lastText: string; postId: string | null; adTitle: string | null;
  win: NewLeadWindow; hoursLeft: number | null; silentDays: number;
}
export interface NewLeadCounts { total: number; urgent: number; expired: number }
export type NewLeadWindowFilter = '' | 'urgent' | 'expired';
export type MineTab = 'old' | 'new';

/** iim_sessions.channel → ไอคอนช่องทาง */
const CHANNEL_PLATFORM: Readonly<Record<string, Platform>> = {
  Facebook: 'facebook', Instagram: 'instagram', Line: 'line', TikTok: 'tiktok', WebChat: 'website', Shopee: 'shopee', Lazada: 'lazada',
};

export const WINDOW_CHIPS: ReadonlyArray<{ value: NewLeadWindowFilter; label: string; count: keyof NewLeadCounts }> = [
  { value: '', label: 'ทั้งหมด', count: 'total' },
  { value: 'urgent', label: 'เร่งด่วน', count: 'urgent' },
  { value: 'expired', label: 'หลุดกรอบ', count: 'expired' },
];

const num = (v: number | string | null | undefined): number => (v == null || v === '' ? 0 : Number(v));

export function mapNewLead(r: NewLeadRowJson): NewLead {
  return {
    msId: String(r.ms_id), channel: r.channel, platform: CHANNEL_PLATFORM[r.channel] ?? 'other', page: r.page ?? '', brand: r.brand,
    name: r.name?.trim() || 'ไม่ระบุชื่อ', ownerTag: r.owner_tag, ownerId: r.owner_id, lastAt: r.last_customer_at,
    lastText: r.last_customer_text ?? '', postId: r.post_id, adTitle: r.ad_title, win: r.win,
    hoursLeft: r.hours_left == null ? null : Number(r.hours_left), silentDays: Number(r.silent_days) || 0,
  };
}

export function mapNewLeadCounts(r: NewLeadCountsJson | null | undefined): NewLeadCounts {
  return { total: num(r?.total), urgent: num(r?.urgent), expired: num(r?.expired) };
}

export type WindowTone = 'ok' | 'urgent' | 'expired' | 'muted';
export function windowLabel(l: Pick<NewLead, 'win' | 'hoursLeft' | 'silentDays'>): { text: string; tone: WindowTone } {
  const h = l.hoursLeft ?? 0;
  switch (l.win) {
    case 'open':
      return { text: `เหลือ ${Math.floor(h / 24)} วัน`, tone: 'ok' };
    case 'urgent':
      return { text: h >= 24 ? `เหลือ ${Math.floor(h / 24)} วัน` : `เหลือ ${Math.max(1, Math.floor(h))} ชม.`, tone: 'urgent' };
    case 'expired':
      return { text: 'หลุดกรอบ', tone: 'expired' };
    default:
      return { text: l.silentDays > 0 ? `เงียบ ${l.silentDays} วัน` : 'ทักวันนี้', tone: 'muted' };
  }
}

/** p_owner ของ RPC: หัวหน้าดูในมุมมองเซลล์ (forUser) ก่อน → ตัวเลือกของหัวหน้า ('all' | 'none' | id เซลล์) → 'me' */
export function ownerParam(o: { isAdmin: boolean; forUser: string | null; pick: string }): string {
  if (o.forUser) return o.forUser;
  if (o.isAdmin && o.pick) return o.pick;
  return 'me';
}

export const mineTabFromSearch = (search: string): MineTab => (new URLSearchParams(search).get('tab') === 'new' ? 'new' : 'old');
/** แท็บใหม่ = ?tab=new อย่างเดียว · แท็บเดิม = ไม่มี query (BasePage เขียนตัวกรองของตัวเองลง URL) */
export const mineTabSearch = (tab: MineTab): string => (tab === 'new' ? '?tab=new' : '');

const RANK: Readonly<Record<NewLeadWindow, number>> = { open: 0, urgent: 0, none: 1, expired: 2 };
/** ลำดับเดียวกับ dsales_new_leads_list: เหลือเวลาน้อยก่อน → ช่องทางไม่มีกรอบ (เงียบนานก่อน) → หลุดกรอบ (เพิ่งหลุดก่อน) */
export function compareNewLeads(a: NewLead, b: NewLead): number {
  const ra = RANK[a.win], rb = RANK[b.win];
  if (ra !== rb) return ra - rb;
  if (ra === 0) return (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || a.msId.localeCompare(b.msId);
  if (ra === 1) return a.lastAt.localeCompare(b.lastAt) || a.msId.localeCompare(b.msId);
  return b.lastAt.localeCompare(a.lastAt) || a.msId.localeCompare(b.msId);
}

/** โหมด fixture: กรอง/เรียง/แบ่งหน้าแบบเดียวกับ RPC (ข้อมูลมาจาก lib/fixtures/newLeads.ts ผ่าน state.newLeadsDemo) */
export function demoNewLeads(
  rows: ReadonlyArray<NewLeadRowJson>,
  f: { owner: string; meId: string; brand: string | null; window: string; q: string; page: number },
): { rows: NewLead[]; total: number; counts: NewLeadCounts } {
  const owner = f.owner === 'me' ? f.meId : f.owner;
  const q = f.q.trim().toLowerCase();
  const scoped = rows.map(mapNewLead).filter((l) =>
    (owner === 'all' || (owner === 'none' ? l.ownerId === null : l.ownerId === owner)) && (!f.brand || l.brand === f.brand));
  const counts: NewLeadCounts = {
    total: scoped.length, urgent: scoped.filter((l) => l.win === 'urgent').length, expired: scoped.filter((l) => l.win === 'expired').length,
  };
  const hit = scoped.filter((l) => (!f.window || l.win === f.window) && (!q || l.name.toLowerCase().includes(q))).sort(compareNewLeads);
  return { rows: hit.slice(f.page * PAGE, (f.page + 1) * PAGE), total: hit.length, counts };
}

export function emptyNewLeadsText(o: { busy: boolean; filtered: boolean }): string {
  if (o.busy) return 'กำลังโหลด…';
  return o.filtered ? 'ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง' : 'ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน';
}
```

- [ ] **Step 4: รันให้ผ่าน**

Run: `npx vitest run lib/domain/newLeads.test.ts` → PASS ทั้งหมด · `npm run typecheck` → ไม่มี error

- [ ] **Step 5: Commit**

```bash
git add lib/domain/newLeads.ts lib/domain/newLeads.test.ts
git commit -m "feat(web): new-lead domain helpers (clock label, owner param, tab, fixture filter)"
```

---

### Task 5: ข้อมูลตัวอย่างโหมด fixture

**Files:**
- Create: `lib/fixtures/newLeads.ts`
- Modify: `lib/fixtures/load.ts` (ใน `return { ... }` ของ `fixturePayload`)
- Modify: `lib/state/reducer.ts:31-40` (`LoadedPayload`)

- [ ] **Step 1: เพิ่มช่องใน `LoadedPayload`** (ต่อจาก `outreachDemo?`) และ import `NewLeadRowJson` จาก `@/lib/api/types`

```ts
  /** ลูกค้าใหม่ตัวอย่างของแท็บ "ลูกค้าใหม่" ใน /mine — โหมด fixture เท่านั้น ล็อกอินจริงไม่มี */
  newLeadsDemo?: NewLeadRowJson[] | null;
```

- [ ] **Step 2: เขียน `lib/fixtures/newLeads.ts`**

```ts
import type { NewLeadRowJson, NewLeadWindow, Rep } from '@/lib/api/types';

// โหมด fixture ของแท็บ "ลูกค้าใหม่": ห้องตัวอย่างคงที่ เวลาอ้างอิง "ตอนเที่ยงของวันนี้" ของ fixture (today = 2026-11-04)
// ครบทุกสถานะ: open / urgent (วันและชั่วโมง) / expired / none (LINE) และเจ้าของ: ตัวเอง, เซลล์อื่น, ไม่มี tag

interface Seed { name: string; channel: string; page: string; brand: string | null; owner: 'me' | 'other' | null; hoursAgo: number; text: string; ad: string | null }
const SEEDS: ReadonlyArray<Seed> = [
  { name: 'คุณแพรวา', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 20, text: 'สนใจคอก Homie ไซซ์ 180 ค่ะ', ad: 'VDO3' },
  { name: 'Mild Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 150, text: 'ผ่อนบัตรได้ไหมคะ', ad: 'VDO น้องอคิณ แม่มุ่ย' },
  { name: 'Nok Natcha', channel: 'Instagram', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 130, text: 'ขอราคาเก้าอี้หัดนั่ง', ad: null },
  { name: 'แม่น้องข้าวปั้น', channel: 'Line', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 240, text: 'เดี๋ยวขอปรึกษาสามีก่อนนะคะ', ad: null },
  { name: 'Ploy P.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 200, text: 'ขอดูรูปสีเทาค่ะ', ad: 'VDO-ปอม' },
  { name: 'Ton Thanakorn', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: 'other', hoursAgo: 40, text: 'คอกแมวมีไซซ์ใหญ่ไหม', ad: 'แมวคุณปัง' },
  { name: 'Jenny Kh.', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: null, hoursAgo: 160, text: 'ส่งต่างจังหวัดไหมคะ', ad: 'VDO-บิชอง' },
  { name: 'Bew Siri', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: null, hoursAgo: 10, text: 'มีหน้าร้านไหมคะ', ad: 'C30101_คอก Hug Bear Set' },
];

const WINDOW_H = 7 * 24, URGENT_H = 2 * 24;
const FB = new Set(['Facebook', 'Instagram']);

export function fixtureNewLeads(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadRowJson[] {
  const noon = new Date(`${today}T12:00:00+07:00`).getTime();
  const other = reps.find((r) => r.id !== meId)?.id ?? null;
  return SEEDS.map((s, i) => {
    const at = new Date(noon - s.hoursAgo * 3600_000).toISOString();
    const left = FB.has(s.channel) ? WINDOW_H - s.hoursAgo : null;
    const win: NewLeadWindow = left === null ? 'none' : left <= 0 ? 'expired' : left <= URGENT_H ? 'urgent' : 'open';
    const ownerId = s.owner === 'me' ? meId : s.owner === 'other' ? other : null;
    return {
      ms_id: 990001 + i, channel: s.channel, page: s.page, brand: s.brand, name: s.name,
      owner_tag: ownerId ? `Admin_${reps.find((r) => r.id === ownerId)?.name.split(' ')[0] ?? 'Demo'}` : null, owner_id: ownerId,
      first_customer_at: at, last_customer_at: at, last_customer_text: s.text, post_id: s.ad ? String(1120000000000000 + i) : null, ad_title: s.ad,
      win, hours_left: left, silent_days: Math.floor(s.hoursAgo / 24), total_count: SEEDS.length,
    };
  });
}
```

- [ ] **Step 3: ส่งเข้า payload ใน `lib/fixtures/load.ts`** — เพิ่ม import `import { fixtureNewLeads } from './newLeads';` และในอ็อบเจกต์ที่ return (ต่อจาก `outreachDemo`):

```ts
    newLeadsDemo: fixtureNewLeads(d.today, d.reps, me.id),
```

- [ ] **Step 4: ตรวจ**

Run: `npm run typecheck` → ไม่มี error · `npx vitest run lib/fixtures` → PASS (guard test ยังผ่าน: `newLeads.ts` ถูก import จาก `load.ts` เท่านั้น)

- [ ] **Step 5: Commit**

```bash
git add lib/fixtures/newLeads.ts lib/fixtures/load.ts lib/state/reducer.ts
git commit -m "feat(web): fixture rooms for the new-lead tab"
```

---

### Task 6: `NewLeadsPanel` + CSS

**Files:**
- Create: `components/newLeads/NewLeadsPanel.tsx`
- Modify: `styles/app.css` (ต่อท้ายส่วน `.tag`, และใน media query มือถือ `@media (max-width: 760px)` ต่อจากกฎ `.base-cards`)

- [ ] **Step 1: เขียน component**

```tsx
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CopyNameButton } from '@/components/leads/ContactBar';
import { FilterButton, FilterSheet } from '@/components/ui/FilterSheet';
import { ChIcon } from '@/components/ui/ChIcon';
import { errorMessage } from '@/lib/api/errors';
import { getNewLeadCounts, getNewLeads } from '@/lib/api/rpc';
import { PAGE, PATHS } from '@/lib/constants';
import { pageBrand } from '@/lib/domain/brand';
import {
  demoNewLeads, emptyNewLeadsText, mapNewLead, mapNewLeadCounts, ownerParam, WINDOW_CHIPS, windowLabel,
  type NewLead, type NewLeadCounts, type NewLeadWindowFilter,
} from '@/lib/domain/newLeads';
import { canNext, pageRange } from '@/lib/domain/pool';
import { platLabel } from '@/lib/jst';
import { fmtDT } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { POOL_DEBOUNCE_MS } from '@/components/campaigns/PoolPanel';

/**
 * แท็บ "ลูกค้าใหม่" ของ /mine — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order (dsales_new_leads_list)
 * - ชิป ทั้งหมด / เร่งด่วน / หลุดกรอบ + จำนวน (dsales_new_leads_counts) · ค้นชื่อ debounce 300 ms · 50 แถว/หน้า
 * - หัวหน้า: ตัวกรองเจ้าของ (ของฉัน / ทั้งทีม / ไม่มี tag / รายเซลล์) ในแผ่นตัวกรอง · โหมดดูในมุมมองเซลล์ = ของเซลล์คนนั้น
 * - ไม่มีปุ่มจอง: เจ้าของมาจาก tag Admin_* ใน JST (ไม่มี tag = ไปติด tag ใน JST)
 * - มือถือ: 1 ลีด = 1 การ์ด (.cards.nl-cards)
 */
export function NewLeadsPanel() {
  const { live, isAdmin, reps, meId, brand: scopeBrand, newLeadsDemo } = useAppState();
  const { forUser } = useActor();
  const { handleAuthError } = useActions();
  const b = pageBrand(scopeBrand);
  const [win, setWin] = useState<NewLeadWindowFilter>('');
  const [pick, setPick] = useState('');
  const [q, setQ] = useState('');
  const [qKey, setQKey] = useState('');
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState(false);
  const closeSheet = useCallback(() => setSheet(false), []);
  const owner = ownerParam({ isAdmin, forUser, pick });
  const [data, setData] = useState<{ rows: NewLead[]; total: number | null; counts: NewLeadCounts | null; err: string }>(
    { rows: [], total: null, counts: null, err: '' });
  const [loading, setLoading] = useState(live);

  useEffect(() => {
    if (q === qKey) return;
    const t = setTimeout(() => {
      setPage(0);
      setQKey(q);
    }, POOL_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, qKey]);

  // จำนวนบนชิป: ไม่ขึ้นกับชิป/คำค้นที่เลือก
  useEffect(() => {
    if (!live) return;
    let alive = true;
    getNewLeadCounts(owner, b || null).then(
      (c) => {
        if (alive) setData((d) => ({ ...d, counts: mapNewLeadCounts(c) }));
      },
      (e: unknown) => {
        if (alive) handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, owner, b, handleAuthError]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    setData((d) => ({ ...d, err: '' }));
    getNewLeads({ owner, brand: b || null, window: win, search: qKey, offset: page * PAGE })
      .then((rows) => {
        if (alive) setData((d) => ({ ...d, rows: rows.map(mapNewLead), total: rows.length ? Number(rows[0].total_count) : page ? d.total : 0 }));
      })
      .catch((e: unknown) => {
        if (alive && !handleAuthError(e)) setData((d) => ({ ...d, err: 'โหลดลูกค้าใหม่ไม่สำเร็จ: ' + errorMessage(e) }));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [live, owner, b, win, qKey, page, handleAuthError]);

  const demo = useMemo(
    () => (live ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand: b || null, window: win, q: qKey, page })),
    [live, newLeadsDemo, owner, meId, b, win, qKey, page],
  );
  const rows = demo ? demo.rows : data.rows;
  const total = demo ? demo.total : data.total;
  const counts = demo ? demo.counts : data.counts;
  const busy = !demo && loading;
  const filtered = !!win || !!qKey || !!pick;
  const pickWin = (v: NewLeadWindowFilter) => {
    setWin((x) => (x === v ? '' : v));
    setPage(0);
  };

  const ownerField = isAdmin && !forUser ? (
    <div className="filter-fields">
      <select id="nl-owner" className="select" aria-label="เจ้าของ" value={pick} onChange={(e) => { setPick(e.target.value); setPage(0); }}>
        <option value="">ของฉัน</option>
        <option value="all">ทั้งทีม</option>
        <option value="none">ไม่มี tag</option>
        {reps.filter((r) => r.id !== meId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </div>
  ) : null;

  return (
    <>
      <div className="toolbar">
        <label className="search wide has-filter" htmlFor="nl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="nl-q" type="search" placeholder="ค้นหาชื่อแชต" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {ownerField ? <FilterButton id="nl-filter-btn" count={pick ? 1 : 0} onClick={() => setSheet(true)} /> : null}
        {busy ? <span className="sub m-hide">กำลังโหลด…</span> : null}
      </div>
      <div className="toolbar">
        <div className="chip-row" id="nl-chips">
          {WINDOW_CHIPS.map((c) => {
            const n = counts ? counts[c.count] : null;
            const on = win === c.value;
            return (
              <button key={c.value || 'all'} type="button" className={`chip ${on ? 'active' : ''}`} data-win={c.value || 'all'} data-n={c.value ? (n ?? undefined) : undefined}
                aria-pressed={on} onClick={() => pickWin(c.value)}>
                <span className="lbl">{c.label}</span>{n !== null ? <span className="count num">{n.toLocaleString('th-TH')}</span> : null}
              </button>
            );
          })}
        </div>
        {sheet ? null : <span className="m-hide">{ownerField}</span>}
        <span className="sub num" id="nl-count">{busy || total == null ? '' : `${total.toLocaleString('th-TH')} คน`}</span>
      </div>
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap cards nl-cards">
        <table>
          <thead>
            <tr><th>ชื่อแชต</th><th>ช่องทาง</th><th>เวลาตอบ</th><th>มาจากโฆษณา</th><th>ข้อความล่าสุดของลูกค้า</th><th>tag</th></tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((l) => {
              const w = windowLabel(l);
              return (
                <tr key={l.msId} data-ms={l.msId}>
                  <td className="c-name">
                    <span className="name-line"><span className="cust-name">{l.name}</span><CopyNameButton text={l.name} /></span>
                  </td>
                  <td className="c-ch"><ChIcon p={l.platform} size={16} /> <span className="sub">{l.page || platLabel(l.platform)}</span></td>
                  <td className="c-win"><span className={`tag nl-win ${w.tone}`} data-win={l.win}>{w.text}</span></td>
                  <td className="c-ad">{l.adTitle ? <span className="sub" title={l.postId ? `post ${l.postId}` : undefined}>📣 {l.adTitle}</span> : <span className="sub">—</span>}</td>
                  <td className="c-msg"><div className="nl-msg">{l.lastText || '—'}</div><div className="sub num">{fmtDT(l.lastAt)}</div></td>
                  <td className="c-tag">{l.ownerTag ? <span className="tag">{l.ownerTag}</span> : <span className="sub">ไม่มี tag</span>}</td>
                </tr>
              );
            }) : (
              <tr><td colSpan={6} className="empty">{emptyNewLeadsText({ busy, filtered })}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        <button className="btn sm" data-nl="prev" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← ก่อนหน้า</button>
        <span className="sub num">{pageRange(page, rows.length, total)}</span>
        <button className="btn sm" data-nl="next" disabled={!canNext(page, rows.length, total)} onClick={() => setPage((p) => p + 1)}>ถัดไป →</button>
      </div>
      {sheet && ownerField ? (
        <FilterSheet onClose={closeSheet} onClear={() => { setPick(''); setPage(0); }} canClear={!!pick}
          doneText={busy || total == null ? 'ดูผลลัพธ์' : `ดูลูกค้า ${total.toLocaleString('th-TH')} คน`}>
          {ownerField}
        </FilterSheet>
      ) : null}
    </>
  );
}
```

ก่อนเขียนให้ตรวจชื่อจริงใน repo (ถ้าต่างให้ใช้ของจริง แล้วแก้ทุกจุดในไฟล์นี้): `fmtDT` ใน `lib/format.ts` (ที่ `lib/jst.ts` import อยู่), `Rep.name` ใน `lib/api/types.ts`, `pageRange` / `canNext` ใน `lib/domain/pool.ts`, `POOL_DEBOUNCE_MS` export จาก `components/campaigns/PoolPanel.tsx`, `useActor()` คืน `forUser`

- [ ] **Step 2: CSS ใน `styles/app.css`** — ต่อจากกฎ `.tag.self`:

```css
.nl-win.ok { color: var(--ok); background: var(--ok-soft); font-weight: 600; }
.nl-win.urgent { color: var(--bad); background: var(--bad-soft); font-weight: 600; }
.nl-win.expired { color: var(--fg-2); background: var(--fill-2); }
.nl-win.muted { color: var(--muted); background: var(--fill); }
.nl-msg { max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mine-tabs { max-width: 320px; margin-bottom: 12px; }
```

และใน `@media (max-width: 760px)` ต่อจากกฎ `.base-cards` ชุดสุดท้าย:

```css
  /* /mine แท็บลูกค้าใหม่: ชื่อ + เวลาตอบ / ช่องทาง · โฆษณา / ข้อความล่าสุด / tag */
  .nl-cards tbody tr { grid-template-columns: minmax(0, 1fr) max-content; }
  .nl-cards td.c-name { grid-column: 1; grid-row: 1; }
  .nl-cards td.c-win { grid-column: 2; grid-row: 1; text-align: right; }
  .nl-cards td.c-ch { grid-column: 1 / -1; grid-row: 2; font-size: 13px; }
  .nl-cards td.c-ad { grid-column: 1 / -1; grid-row: 3; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nl-cards td.c-msg { grid-column: 1 / -1; grid-row: 4; }
  .nl-cards td.c-msg .nl-msg { max-width: none; }
  .nl-cards td.c-tag { grid-column: 1 / -1; grid-row: 5; }
```

ตรวจว่า `--ok`, `--ok-soft`, `--fill`, `--fill-2`, `--fg-2`, `--muted`, `--bad`, `--bad-soft` มีทั้ง light และ dark ใน `styles/tokens.css` (มีแล้ว ณ 2026-12-04 — ถ้าตัวไหนไม่มี ใช้ตัวที่มี ห้าม hard-code สี) · ตรวจว่ากฎทั่วไป `.cards tbody tr` ในมือถือเป็น `display: grid` แล้ว (มีอยู่ก่อน `.lead-cards`) ถ้าไม่ใช่ ให้เพิ่ม `display: grid;` ใน `.nl-cards tbody tr`

- [ ] **Step 3: ตรวจ**

Run: `npm run typecheck` และ `npm run lint` → ไม่มี error

- [ ] **Step 4: Commit**

```bash
git add components/newLeads/NewLeadsPanel.tsx styles/app.css
git commit -m "feat(web): new-lead list with clock chips, owner filter and phone cards"
```

---

### Task 7: แท็บใน `/mine`

**Files:**
- Create: `components/newLeads/MineTabs.tsx`
- Modify: `app/(app)/mine/page.tsx`

- [ ] **Step 1: เขียน `MineTabs`**

```tsx
'use client';

import { useState } from 'react';
import { BasePage } from '@/components/campaigns/BasePage';
import { mineTabFromSearch, mineTabSearch, type MineTab } from '@/lib/domain/newLeads';
import { NewLeadsPanel } from './NewLeadsPanel';

/** /mine: ลูกค้าเก่า (BasePage เดิม) / ลูกค้าใหม่ (?tab=new) — render หลังโหลดฝั่ง client เหมือน BasePage จึงอ่าน URL ตอนเริ่มได้ */
export function MineTabs() {
  const [tab, setTab] = useState<MineTab>(() => (typeof window === 'undefined' ? 'old' : mineTabFromSearch(window.location.search)));
  const go = (t: MineTab) => {
    if (t === tab) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${mineTabSearch(t)}`);
    setTab(t);
  };
  return (
    <>
      <div className="seg mine-tabs" role="tablist" id="mine-tabs">
        <button type="button" role="tab" aria-selected={tab === 'old'} className={tab === 'old' ? 'active' : ''} data-tab="old" onClick={() => go('old')}>ลูกค้าเก่า</button>
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'active' : ''} data-tab="new" onClick={() => go('new')}>ลูกค้าใหม่</button>
      </div>
      {tab === 'new' ? <NewLeadsPanel /> : <BasePage scope="mine" />}
    </>
  );
}
```

- [ ] **Step 2: ใช้ใน `app/(app)/mine/page.tsx`**

```tsx
import { MineTabs } from '@/components/newLeads/MineTabs';

export default function MinePage() {
  return <MineTabs />;
}
```

- [ ] **Step 3: ตรวจด้วยตาในโหมด fixture**

ใช้ preview (launch config `directsale-ui-fixtures` ใน `C:\Claude Ai\Directsale\.claude\launch.json` ชี้ checkout อื่น — เพิ่ม config ใหม่ `directsale-newleads-fixtures`: `npm run dev -- -p 3220` ใน worktree นี้ พร้อม env `NEXT_PUBLIC_FIXTURES=1`) เปิด `/mine?tab=new` ที่ 1440 และ 390 → เห็นแท็บ 2 ปุ่ม, ชิป 3 อัน, ลีด 5 แถวของ Dev MPD เรียง urgent ก่อน, ป้าย "หลุดกรอบ" / "เงียบ 10 วัน", ไม่มี error ใน console · กดแท็บลูกค้าเก่า → หน้าเดิมทำงานปกติ และ URL ไม่มี `tab`

- [ ] **Step 4: Commit**

```bash
git add components/newLeads/MineTabs.tsx "app/(app)/mine/page.tsx"
git commit -m "feat(web): old / new customer tabs on /mine"
```

---

### Task 8: e2e

**Files:**
- Create: `e2e/new-leads.spec.ts`
- Modify: `e2e/mobile-fit.spec.ts:7` (รายการ `PAGES`)

- [ ] **Step 1: เขียน `e2e/new-leads.spec.ts`**

```ts
import { expect, test } from '@playwright/test';
import { pinAllBrands } from './brand-pin';

// แท็บ "ลูกค้าใหม่" ใน /mine (โหมด fixture: Dev MPD หัวหน้า, ข้อมูลจาก lib/fixtures/newLeads.ts)
const APP = 'http://127.0.0.1:3100';

test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead tab: clock chips and owner filter (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/mine?tab=new`);
    await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
    await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);
    // urgent ก่อน: Mild Ch. (เหลือ 18 ชม.) แล้ว Nok (38 ชม.) → open → LINE → หลุดกรอบ
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Mild Ch.', 'Nok Natcha', 'คุณแพรวา', 'แม่น้องข้าวปั้น', 'Ploy P.']);
    await expect(page.locator('.nl-cards tbody tr').first().locator('.nl-win')).toHaveText('เหลือ 18 ชม.');
    await expect(page.locator('#nl-chips [data-win="urgent"] .count')).toHaveText('2');

    await page.locator('#nl-chips [data-win="expired"]').click();
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Ploy P.']);
    await page.locator('#nl-chips [data-win="expired"]').click();

    // หัวหน้า: ไม่มี tag
    if (size.tag === 'mobile') await page.locator('#nl-filter-btn').click();
    await page.locator('#nl-owner').selectOption('none');
    if (size.tag === 'mobile') await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
    // Jenny (FB ทักเมื่อ 160 ชม. → เหลือ 8 ชม.) ก่อน Bew (10 ชม. → เหลือ 158 ชม.)
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Jenny Kh.', 'Bew Siri']);

    // กลับแท็บลูกค้าเก่า: URL ไม่มี tab
    await page.locator('#mine-tabs [data-tab="old"]').click();
    await expect(page).toHaveURL(/\/mine$/);
    await expect(page.locator('.base-cards')).toBeVisible();
  });
}
```

(ตัวเลขมาจาก `lib/fixtures/newLeads.ts`: กรอบ 168 ชม. − ชั่วโมงที่ผ่านไป · ของ Dev MPD: Mild 150 → 18 ชม., Nok 130 → 38 ชม., แพรวา 20 → 148 ชม., แม่น้องข้าวปั้น LINE 240 ชม. = เงียบ 10 วัน, Ploy 200 → หลุดกรอบ)

- [ ] **Step 2: เพิ่มหน้าใน `e2e/mobile-fit.spec.ts:7`**

```ts
const PAGES = ['/leads', '/mine', '/mine?tab=new', '/pool', '/rfm', '/outreach', '/campaigns/bebeplay', '/campaigns/hosttail', '/dashboard', '/setup'];
```

- [ ] **Step 3: รัน**

Run: `npx playwright test e2e/new-leads.spec.ts e2e/mobile-fit.spec.ts`
Expected: PASS ทั้งหมด (ภาพ e2e เดิมของ `/mine` ไม่ควรเปลี่ยนนอกจากแท็บที่เพิ่มด้านบน — ถ้า `visual-parity` ของ `/mine` ล้มเพราะแท็บ ให้รัน `npx playwright test e2e/visual-parity.spec.ts --update-snapshots=changed -g mine` แล้ว**ดูภาพก่อน commit**; ถ้าเครื่องโหลดฟอนต์ Google ไม่ได้ ห้ามอัปเดต baseline — บันทึกไว้ในรายงานแทน ตามหมายเหตุใน `CLAUDE.md`)
แล้ว `npm run build` → `npm run check:fixtures` → `ok`

- [ ] **Step 4: Commit**

```bash
git add e2e/new-leads.spec.ts e2e/mobile-fit.spec.ts
git commit -m "test(e2e): new-lead tab on desktop and phone"
```

---

### Task 9: เอกสาร + ตรวจรวม

**Files:**
- Modify: `CLAUDE.md` (รายการ migration ใต้ `20261126150000_dsales_rfm_config.sql`, Architecture `components/`)
- Modify: `docs/DATABASE.md` (ตาราง/ RPC)

- [ ] **Step 1: `CLAUDE.md`** — เพิ่มบรรทัด migration:

```markdown
  - `20261204100000_dsales_new_leads.sql` — **Segment "ลูกค้าใหม่"** (spec `docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md`): ห้อง Facebook / IG / LINE / TikTok / WebChat ที่ลูกค้าพิมพ์มาใน 30 วัน (`new_lead_max_days`) และยังไม่ผูกเบอร์ที่มี order · ไม่นับห้องที่มี tag `ปิดการขาย` (`new_lead_closed_tags`) หรือ tag CS เดิม · ตาราง `dsales_new_leads` (ภายใน ไม่มี grant) สรุปโดย `dsales_refresh_new_leads()` (incremental จาก `iim_sessions.fetched_at`, เขียนเฉพาะแถวที่เปลี่ยน) cron `dsales-refresh-new-leads` นาทีที่ 15/45 · เจ้าของ = tag `Admin_*` ของห้อง → `jst_tags` · นาฬิกา 7 วันนับจากข้อความล่าสุดของลูกค้า คำนวณตอนอ่านใน `dsales_new_leads_scoped` ที่เดียว (`open` / `urgent` ≤ 2 วัน / `expired` / `none` = ช่องทางไม่มีกรอบ) · RPC `dsales_new_leads_list(p_owner, p_brand, p_window, p_search, p_limit, p_offset)` / `dsales_new_leads_counts(p_owner, p_brand)` (`p_owner` = `me` | `all` / `none` หัวหน้า | uuid) · เว็บ: แท็บ "ลูกค้าใหม่" ใน `/mine` (`?tab=new`, `components/newLeads/`); test `34_new_leads.sql`
```

และใน Architecture ใต้ `components/` เพิ่ม `newLeads/  # MineTabs (/mine ลูกค้าเก่า/ใหม่), NewLeadsPanel`

- [ ] **Step 2: `docs/DATABASE.md`** — เพิ่มหัวข้อ `dsales_new_leads` (คอลัมน์ตาม migration), settings 6 ตัว, RPC 2 ตัว และ cron ใหม่ (ระบุว่ารันทุก 30 นาที เบาเพราะ incremental + เวลาที่วัดได้ใน Task 2)

- [ ] **Step 3: ตรวจรวม**

Run: `npm run typecheck` · `npm run lint` · `npm test` → ผ่านทั้งหมด

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/DATABASE.md
git commit -m "docs: new-lead segment in CLAUDE.md and DATABASE.md"
```

- [ ] **Step 5: รายงานผู้ใช้ (ไม่ push)** — จำนวนลีดใหม่จริงจาก Task 2 Step 5 (ทั้งหมด / มีเจ้าของ / มาจากโฆษณา), เวลา refresh, ภาพหน้าจอ `/mine?tab=new` (fixture) ที่ 390 และ 1440, แล้วถามว่าจะ push branch + เปิด PR ไหม (ใช้ `GH_TOKEN=$(gh auth token --user DevTeamMPD)`)
