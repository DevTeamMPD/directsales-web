# ติดตามลูกค้าใหม่ (บันทึก + ส่งข้อความ) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เซลล์ติดตามห้องในแท็บ "ลูกค้าใหม่" (`/mine?tab=new`) ได้แบบเดียวกับ Direct Sale — บันทึกโทร/แชต + สถานะ + วันนัด, ดูประวัติต่อห้อง, ส่งข้อความผ่าน worker JST ทีละห้องและเป็นชุด — โดย**ไม่สร้างแถวใน `dsales_leads` และไม่เขียน `dsales_interactions`** (ค่าคอม Direct Sale ต้องไม่นับซ้ำ)

**Architecture:** ข้อมูลติดตามอยู่ในตารางภายในใหม่ 2 ตาราง ผูก `ms_id` (`dsales_new_lead_follow` 1 แถว/ห้อง + `dsales_new_lead_logs` ประวัติ) · คิวส่งเดิม `dsales_outreach_queue` / `dsales_outreach_batches` ได้คอลัมน์ `kind` (`customer` = Direct Sale เดิม, `new_lead` = ห้องที่ไม่มีเบอร์) · `dsales_worker_report` แยกทางตาม `kind`: `new_lead` เขียน log/follow ของลูกค้าใหม่ ไม่แตะ `dsales_interactions` · list/counts ของแท็บลูกค้าใหม่ drop + create ใหม่ให้คืนสถานะติดตาม + ตัวกรอง `p_follow` · หน้าเว็บเพิ่ม 3 โมดัล (บันทึก / ประวัติ / ส่งข้อความ) + ช่องเลือก + `SelectionBar` ใน `NewLeadsPanel`

**Tech Stack:** Supabase Postgres (plpgsql) ผ่าน MCP · Next.js 15 / React 19 / TypeScript strict · Vitest · Playwright

**Spec:** `docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md` (ทุกข้อ ยกเว้นข้อ 7 AI ซึ่งแค่เว้นที่ไว้)

**ทำงานใน worktree:** `C:\Claude Ai\Directsale\directsales-web-newleads` (branch `feat/new-leads`) — `node_modules` เป็น junction ไป checkout หลักแล้วจากแผน 1

**กฎของ repo ที่ต้องทำตาม (จาก `CLAUDE.md`):** ลำดับ migration = test ล้มก่อน → dry run ในธุรกรรมเดียว → **ขออนุญาตผู้ใช้** → `apply_migration` → test ผ่าน → regression ทีละไฟล์ (1 ไฟล์ / 1 ครั้ง `execute_sql`, ห้ามรัน 04/04b) · RPC ใหม่ `security definer` + `set search_path = dsales, public` + `dsales_uid()` + `revoke … from public, anon` / `grant execute … to authenticated` · ตารางภายในห้าม grant · ข้อความบนจอภาษาไทย · สีจาก `styles/tokens.css` เท่านั้น · ปุ่มบนมือถือ ≥ 44px (`--tap`) · ไฟล์นอก `lib/fixtures/` ห้ามมีข้อความ `lib/fixtures` (แม้ในคอมเมนต์ — `lib/fixtures/guard.test.ts`) · commit อังกฤษ conventional ผู้เขียน `DevTeamMPD <dev@mpdgroup.co>` + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` · ห้าม push/merge โดยไม่ถาม

**คำสั่ง commit ทุกครั้งในแผนนี้:** `git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

---

## จุดที่ spec ไม่ชัด และสิ่งที่ตัดสินใจในแผนนี้

| # | spec | ตัดสินใจ |
|---|---|---|
| 1 | ข้อ 6 บอกว่า "ระบบส่งเดิมข้ามห้อง FB/IG ที่ลูกค้าไม่ได้ทักใน 24 ชม." แต่ค่าจริง `meta_window_hours` = **168** (Direct Sale ใช้ 7 วัน) | ลูกค้าใหม่ใช้ setting แยก `new_lead_send_window_hours` = 24 ตาม spec · ไม่แตะ `meta_window_hours` ของ Direct Sale · วิธีตรวจกรอบเหมือน `dsales_outreach_room` (ห้อง `expired` หรือ FB/IG ที่ข้อความลูกค้าล่าสุดใน `dsales_chat_messages_v` เก่ากว่ากรอบ) |
| 2 | ข้อ 5 "โหมด fixture บันทึก/ส่งได้ในหน่วยความจำ เหมือน Direct Sale" แต่ Direct Sale โหมด fixture แค่ toast `FIXTURE_NO_WRITE` | ลูกค้าใหม่เขียนลง state ในหน่วยความจำจริง (action `setNewLeadsDemo`) **และ** toast ต่อท้าย `FIXTURE_NO_WRITE` — e2e ต้องเห็นผลบนจอ |
| 3 | ไม่สนใจ/ติดต่อไม่ได้ "อยู่ท้ายรายการ เห็นได้ด้วยชิป" ไม่บอกว่านับในชิปนาฬิกาไหม | อยู่ท้ายรายการปกติ (`sort_rank` 3, ติดต่อล่าสุดก่อน) · ไม่นับใน `urgent` / `expired` และชิปนาฬิกาไม่แสดงห้องเหล่านี้ · ชิป "ไม่สนใจ/ติดต่อไม่ได้" ไม่มีตัวเลข (counts ใน spec มีแค่ `todo`, `today`) · `total` ยังนับรวม |
| 4 | ไม่ได้บอกกรณี template คนละแบรนด์กับเพจของห้อง | เหตุผลข้ามใหม่ `wrong_brand` (เฉพาะเมื่อส่ง `p_template`; ข้อความพิมพ์เองไม่ตรวจแบรนด์) |
| 5 | batch ของข้อความพิมพ์เอง: spec บอกแค่ `template_id` nullable | `brand` ของ batch เป็น null ได้เฉพาะ `kind = 'new_lead'` (= แบรนด์ของ template หรือ null) · ไม่สร้างแถว batch ถ้าไม่มีห้องเข้าคิวเลย (`batch_id` = null) |
| 6 | view-as + ผู้บันทึกของแถวที่ worker ส่ง | บันทึก: หัวหน้าไม่ได้ view-as → `rep_id` = เจ้าของห้อง (ไม่มีเจ้าของ = หัวหน้า), `logged_by` = หัวหน้าเมื่อไม่ใช่ตัวเอง (เหมือน `dsales_log`) · view-as → `rep_id` = เซลล์คนนั้น และห้องต้องเป็นของเซลล์คนนั้น (ไม่ใช่ = `forbidden` / `not_owner`) · worker: `rep_id` = เจ้าของห้องตอนส่ง (ไม่มี = ผู้สั่งส่ง), `logged_by` = ผู้สั่งส่งเมื่อไม่ใช่คนเดียวกัน |
| 7 | โหมดทดสอบของ worker (`outreach_test_mode`, production เปิดอยู่) ไม่ได้พูดถึง | เหมือน Direct Sale: ส่งเข้าห้องทดสอบแล้ว **ไม่เขียน log / ไม่เปลี่ยน follow** |
| 8 | ข้อ 4 บอก `dsales_worker_claim` "ไม่ต้องแก้" | ต้องแก้ 1 บรรทัด: คำนำหน้าโหมดทดสอบ `coalesce(nullif(chat_name,''), phone_normalized)` เป็น null เมื่อห้องไม่มีชื่อและไม่มีเบอร์ → ทั้งข้อความเป็น null (worker ปฏิเสธ job) → เติม `'ห้อง ' \|\| ms_id` |
| 9 | คอลัมน์ของ `dsales_new_lead_logs` | เพิ่ม `due date` (วันนัดของบันทึกนั้น ไว้แสดงในประวัติ) · `created_at` default `clock_timestamp()` (เรียงใหม่สุดก่อนได้แม้บันทึกหลายครั้งในธุรกรรมเดียว) |
| 10 | list คืน `follow_status`, `callback_date`, `last_contact_at`, `last_rep_name`, `queued` | เพิ่ม `interest` ด้วย (ฟอร์มบันทึกเติมสินค้าที่สนใจเดิม + เตรียมให้ AI ข้อ 7) |
| 11 | `{โฆษณา}` เป็นตัวแปรใหม่ของ template กลาง | `dsales_outreach_plan` ของ Direct Sale แทน `{โฆษณา}` ด้วยค่าว่าง (template เดียวใช้ได้ทั้งสองหน้า) · หน้า ตั้งค่า แสดงตัวแปรใหม่ในคำอธิบาย |
| 12 | ไม่มีหน้าดู/ยกเลิกคิวของลูกค้าใหม่ | ไม่ทำหน้าใหม่ · `/outreach` แสดงเฉพาะชุดของ Direct Sale (`dsales_outreach_batches_mine` กรอง `kind = 'customer'`) · `dsales_outreach_cancel` ยกเลิกได้ทุก kind ตาม id (ไม่มีปุ่มสำหรับ new_lead ในงานนี้) |
| 13 | หมายเหตุว่าง / ปิดการขายไม่บังคับบิล | `p_note` ว่าง = null · ไม่สนใจ (`lost`) ต้องมีหมายเหตุ · ปิดการขาย: เลขบิล/ยอด/วันที่ไม่บังคับ (`closed_at` ไม่ส่ง = วันนี้เวลาไทย), ยอดติดลบ = `invalid_amount` · เปลี่ยนเป็นสถานะอื่นภายหลัง → ล้างข้อมูลปิดการขายของแถว follow |
| 14 | "ประวัติ ตามสิทธิ์อ่านเดียวกับรายการ" | เซลล์อ่านได้เฉพาะห้องที่ `dsales_new_leads.owner_id` = ตัวเอง (อื่น = `forbidden`) · หัวหน้าอ่านได้ทุกห้อง (รวมห้องที่หลุดจาก Segment แล้ว) |
| 15 | ส่งเป็นชุดใช้โมดัลแยกหรือไม่ | ใช้โมดัลเดียวกับส่งทีละห้อง (`NewLeadSendModal` รับหลายห้อง) — กล่องข้อความ + เลือก template เติมลงกล่อง + ตัวอย่างรายห้อง |

ผู้อ่านคิวเดิมทั้งหมด (ตรวจจาก DB จริง 2026-12-04) และสิ่งที่ทำกับ `kind`:

| ผู้อ่าน | ทำอะไร |
|---|---|
| `dsales_outreach_batches_mine` | **กรอง `kind = 'customer'`** (หน้า `/outreach` = Direct Sale) |
| `dsales_outreach_batch` | ไม่แก้ (inner join `dsales_templates` + ไม่มีหน้าไหนเปิด batch ของลูกค้าใหม่) |
| `dsales_outreach_cancel` | ไม่แก้ (ตาม id + ผู้สั่ง/หัวหน้า ใช้ได้ทุก kind) |
| `dsales_outreach_plan` / `_preview` / `dsales_enqueue_outreach` | ไม่ต้องกรอง: `already_queued` เทียบ `phone_normalized = ph` ซึ่งแถว new_lead เป็น null ไม่มีวันตรง · insert เดิมได้ `kind` default `customer` · แก้แค่ `{โฆษณา}` |
| `dsales_release_excluded_leads` | ไม่แก้ (ยกเลิกคิวตามเบอร์) |
| `dsales_reset_trial_data` | ไม่แก้ (ลบคิว/ชุดทั้งหมด → `dsales_new_lead_logs.outreach_id` เป็น null เอง) |
| `dsales_worker_claim` | ไม่กรอง (worker ส่งทั้งสอง kind คิวเดียวกัน) · แก้คำนำหน้าโหมดทดสอบ |
| `dsales_worker_report` | แยกทางตาม `kind` |
| `dsales_worker_heartbeat` / `dsales_worker_status_get` | ไม่กรอง (นับภาระของ worker ตัวเดียวกัน) |
| cron `dsales-outreach-tick` (`dsales_tick_kick`) | ไม่อ่านคิว |
| `tools/jst-worker/worker-core.mjs` | ใช้แค่ `target_ms_id` / `message` / `chat_name` (ไม่ใช้เบอร์) — `chat_name` ของแถว new_lead = ชื่อห้องจริงจาก `dsales_room_of` หรือ null (ห้ามใส่ชื่อที่แต่งเอง เพราะ worker ตรวจ `room_mismatch` จากชื่อห้อง) |

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `supabase/tests/36_new_lead_follow.sql` | SQL test: สิทธิ์, กติกาบันทึก, list/counts/ตัวกรอง, preview/send, worker report ไม่เขียน interactions, Direct Sale เดิมไม่เปลี่ยน |
| Create `supabase/migrations/20261204120000_dsales_new_lead_follow.sql` | setting, 2 ตาราง, `kind` ของคิว/ชุด, worker claim/report, plan/batches_mine ของ Direct Sale, RPC 4 ตัว + plan ภายใน, scoped/list/counts ใหม่ |
| Modify `lib/api/types.ts` | ฟิลด์ follow ใน `NewLeadRowJson`, `todo`/`today` ใน counts, type ของ log/preview/send |
| Modify `lib/api/rpc.ts` + `lib/api/rpc.test.ts` | `logNewLead`, `getNewLeadHistory`, `previewNewLeadSend`, `sendNewLeads`, `getNewLeads` + `p_follow` |
| Modify `lib/api/errors.ts` | ข้อความ error ใหม่ |
| Modify `lib/domain/newLeads.ts` + `newLeads.test.ts` | ฟิลด์ follow, ชิปการติดตาม, ลำดับ rank 3, counts `todo`/`today`, ตัด won ในโหมด fixture |
| Create `lib/domain/newLeadFollow.ts` + `newLeadFollow.test.ts` | ฟอร์มบันทึก, เหตุผลข้าม, การเลือกห้อง, ประวัติ, เขียนในหน่วยความจำของโหมด fixture |
| Modify `lib/domain/outreach.ts` + `outreach.test.ts` | ตัวแปร `{โฆษณา}` |
| Modify `lib/fixtures/newLeads.ts`, `lib/fixtures/load.ts` | สถานะติดตาม + บันทึกตัวอย่าง + ห้องที่ 9 (ไม่สนใจ) |
| Modify `lib/state/reducer.ts` + `reducer.test.ts` | `newLeadLogsDemo` + action `setNewLeadsDemo` |
| Create `components/newLeads/NewLeadLogModal.tsx` | popup บันทึก |
| Create `components/newLeads/NewLeadHistoryModal.tsx` | popup ประวัติ |
| Create `components/newLeads/NewLeadSendModal.tsx` | popup ส่งข้อความ (1 ห้อง / หลายห้อง) |
| Modify `components/newLeads/NewLeadsPanel.tsx`, `MineTabs.tsx`, `useNewLeadCounts.ts` | คอลัมน์การติดตาม + ปุ่ม, ช่องเลือก + `SelectionBar`, ชิปใหม่, โหลดใหม่หลังบันทึก/ส่ง |
| Modify `styles/app.css` | `.nl-follow`, `.nl-act`, `.nl-queued`, การ์ดมือถือ |
| Modify `e2e/new-leads.spec.ts` | บันทึก (desktop + มือถือ), ปิดการขาย, ส่งทีละห้อง, ส่งเป็นชุด, ชิปใหม่ |
| Modify `CLAUDE.md`, `docs/DATABASE.md` | เอกสาร |

---

### Task 0: ตรวจ worktree ก่อนเริ่ม

**Files:** ไม่มี

- [ ] **Step 1: อยู่ branch ถูกและไม่มีงานค้าง**

Run (ใน worktree): `git status --short --branch`
Expected: `## feat/new-leads` และไม่มีไฟล์แก้ค้าง (มีแค่ไฟล์แผนนี้ที่ commit แล้ว)

- [ ] **Step 2: `node_modules` (junction) และ `.env.local` มีอยู่**

Run: `Test-Path node_modules\next; Test-Path .env.local`
Expected: `True` ทั้งสองบรรทัด (ถ้า `node_modules` ไม่มี: `cmd /c mklink /J "C:\Claude Ai\Directsale\directsales-web-newleads\node_modules" "C:\Claude Ai\Directsale\directsales-web\node_modules"` · ถ้า `.env.local` ไม่มี: copy จาก `C:\Claude Ai\Directsale\directsales-web\.env.local` ห้าม commit)

- [ ] **Step 3: test เดิมผ่าน**

Run: `npm test`
Expected: Vitest ผ่านทั้งหมด (ห้าม `npm install` ใน checkout หลัก — ถ้าแพ็กเกจไม่ตรงให้หยุดถามผู้ใช้)

---

### Task 1: SQL test 36 (ต้องล้มก่อน)

**Files:**
- Create: `supabase/tests/36_new_lead_follow.sql`

ข้อมูลทดสอบอยู่ในธุรกรรมที่ rollback: ห้องปลอม `ms_id` ติดลบใน `public.iim_sessions` / `public.iim_messages` (เวลา `iim_messages.time` เก็บเวลาไทยแปะ UTC จึง `+ interval '7 hours'`) และแถวใน `dsales.dsales_new_leads` ใส่ตรง (ไม่รัน refresh) · เซลล์ทดสอบ 2 คนจาก `auth.users` ที่ยังไม่เป็นสมาชิก (แบบ test 08f) · worker = หัวหน้าคนแรก (ตั้ง `worker_user_ids` ในธุรกรรม)

- [ ] **Step 1: เขียน test**

```sql
begin;
-- ติดตามลูกค้าใหม่ (20261204120000). Rolled back.
-- ห้องปลอม ms_id ติดลบ (เจ้าของ = s1 เว้นแต่ระบุ) · เวลา = ข้อความล่าสุดของลูกค้า
--  -9301 FB 2 ชม. โฆษณา 'VDO ทดสอบ'          -9302 FB 3 วัน (เลยกรอบส่ง 24 ชม.)     -9303 LINE ไม่มีชื่อ 10 วัน
--  -9304 FB 2 ชม. ของ s2                      -9305 FB 2 ชม. ไม่มีเจ้าของ            -9306 FB 2 ชม. (จะปิดการขาย)
--  -9307 LINE Host Tail 5 วัน                 -9308 FB 1 วัน ไม่มีห้องใน iim          -9309 FB 8 วัน (หลุดกรอบ → ไม่สนใจ)
--  -9310 FB 2 ชม. ไม่มีเจ้าของ (หัวหน้าส่ง)    -9399 ไม่อยู่ในลูกค้าใหม่
-- งานลูกค้าใหม่ห้ามเพิ่มแถว dsales_interactions / dsales_leads (ค่าคอม Direct Sale) · ส่วนท้ายตรวจว่า Direct Sale ยังเหมือนเดิม
create temp table _r (k text, v text) on commit drop;
grant all on _r to authenticated;
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_tpl uuid; v_max int; v_admin_name text;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_err text; j jsonb; c jsonb; v_ids bigint[]; v_n bigint; r record; i int;
  v_b1 uuid; v_b2 uuid; v_q uuid; v_lead uuid; v_dsb uuid; v_dsq uuid;
begin
  -- 0) โครงสร้าง + สิทธิ์
  assert to_regclass('dsales.dsales_new_lead_follow') is not null, 'dsales_new_lead_follow missing';
  assert to_regclass('dsales.dsales_new_lead_logs') is not null, 'dsales_new_lead_logs missing';
  assert not has_table_privilege('authenticated', 'dsales.dsales_new_lead_follow', 'select'), 'follow table must stay internal';
  assert not has_table_privilege('authenticated', 'dsales.dsales_new_lead_logs', 'select'), 'log table must stay internal';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_log(bigint,text,text,text,text,date,text,text[],numeric,date,uuid)', 'execute'), 'log rpc granted';
  assert not has_function_privilege('anon', 'dsales.dsales_new_lead_log(bigint,text,text,text,text,date,text,text[],numeric,date,uuid)', 'execute'), 'log rpc not for anon';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_history(bigint)', 'execute'), 'history rpc granted';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_send_preview(bigint[],uuid,text,uuid)', 'execute'), 'preview rpc granted';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_lead_send(bigint[],uuid,text,uuid)', 'execute'), 'send rpc granted';
  assert not has_function_privilege('authenticated', 'dsales.dsales_new_lead_send_plan(bigint[],uuid,text,uuid,boolean)', 'execute'), 'send plan is internal';
  assert has_function_privilege('authenticated', 'dsales.dsales_new_leads_list(text,text,text,text,integer,integer,text,text)', 'execute'), 'list (8 args) granted';
  assert (dsales.dsales_setting('new_lead_send_window_hours') #>> '{}')::int = 24, 'new_lead_send_window_hours = 24';
  assert position('{โฆษณา}' in pg_get_functiondef('dsales.dsales_outreach_plan(text[],uuid,uuid)'::regprocedure)) > 0,
         'Direct Sale plan blanks {โฆษณา}';

  -- 1) ผู้ใช้ + คิวสะอาด + settings (ทั้งหมด rollback)
  select user_id, display_name into v_admin, v_admin_name from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  assert v_admin is not null and v_s1 is not null and v_s2 is not null, 'need 1 admin + 2 spare auth users';
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'ZZ S1', true), (v_s2, 'sales', 'ZZ S2', true);
  update dsales.dsales_outreach_queue set status = 'cancelled' where status in ('queued', 'sending');
  update dsales.dsales_outreach_queue set sent_at = now() - interval '1 day' where sent_at > now() - interval '1 day';
  insert into dsales.dsales_settings (key, value) values
    ('worker_interval_seconds', '0'::jsonb), ('line_monthly_cap', '0'::jsonb), ('outreach_test_mode', 'true'::jsonb),
    ('outreach_test_ms_ids', '[999]'::jsonb), ('worker_primary', '""'::jsonb), ('worker_user_ids', jsonb_build_array(v_admin::text)),
    ('new_lead_send_window_hours', '24'::jsonb), ('new_lead_window_days', '7'::jsonb), ('new_lead_urgent_days', '2'::jsonb),
    ('new_lead_window_channels', '["Facebook", "Instagram"]'::jsonb)
  on conflict (key) do update set value = excluded.value;
  v_max := coalesce((dsales.dsales_setting('outreach_max_batch') #>> '{}')::int, 50);
  insert into dsales.dsales_templates (brand, name, body, created_by)
    values ('bebeplay', 'ZZ nl', 'สวัสดี {ชื่อ} จาก {ร้าน} โฆษณา {โฆษณา} สินค้า[{สินค้าล่าสุด}]', v_admin) returning id into v_tpl;

  -- 2) ห้องปลอม
  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9301, 'ZZF ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9302, 'ZZF ลูกค้า 2', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9303, null, 'Line', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9304, 'ZZF ลูกค้า 4', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9305, 'ZZF ลูกค้า 5', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9306, 'ZZF ลูกค้า 6', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9307, 'ZZF ลูกค้า 7', 'Line', 'Host Tail', '[]', now() + interval '7 hours', now()),
    (-9309, 'ZZF ลูกค้า 9', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9310, 'ZZF ลูกค้า 10', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now());
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (-93011, -9301, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'สนใจค่ะ'),
    (-93021, -9302, now() - interval '3 days' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (-93031, -9303, now() - interval '10 days' + interval '7 hours', 'customer', 'txt', 'สอบถามค่ะ'),
    (-93041, -9304, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'ขอรูป'),
    (-93051, -9305, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'มีหน้าร้านไหม'),
    (-93061, -9306, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'โอนแล้วค่ะ'),
    (-93071, -9307, now() - interval '5 days' + interval '7 hours', 'customer', 'txt', 'คอกแมว'),
    (-93091, -9309, now() - interval '8 days' + interval '7 hours', 'customer', 'txt', 'ขอดูสีเทา'),
    (-93101, -9310, now() - interval '2 hours' + interval '7 hours', 'customer', 'txt', 'ส่งต่างจังหวัดไหม');
  insert into dsales.dsales_new_leads (ms_id, channel, page, brand, name, owner_tag, owner_id, first_customer_at, last_customer_at,
                                       last_customer_text, ad_title) values
    (-9301, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 1', 'Admin_ZZ1', v_s1, now() - interval '2 hours', now() - interval '2 hours', 'สนใจค่ะ', 'VDO ทดสอบ'),
    (-9302, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 2', 'Admin_ZZ1', v_s1, now() - interval '3 days', now() - interval '3 days', 'ราคาเท่าไหร่', null),
    (-9303, 'Line', 'Bebeplayofficial', 'bebeplay', null, 'Admin_ZZ1', v_s1, now() - interval '10 days', now() - interval '10 days', 'สอบถามค่ะ', null),
    (-9304, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 4', 'Admin_ZZ2', v_s2, now() - interval '2 hours', now() - interval '2 hours', 'ขอรูป', null),
    (-9305, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 5', null, null, now() - interval '2 hours', now() - interval '2 hours', 'มีหน้าร้านไหม', null),
    (-9306, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 6', 'Admin_ZZ1', v_s1, now() - interval '2 hours', now() - interval '2 hours', 'โอนแล้วค่ะ', null),
    (-9307, 'Line', 'Host Tail', 'hosttail', 'ZZF ลูกค้า 7', 'Admin_ZZ1', v_s1, now() - interval '5 days', now() - interval '5 days', 'คอกแมว', null),
    (-9308, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 8', 'Admin_ZZ1', v_s1, now() - interval '1 day', now() - interval '1 day', 'ขอราคา', null),
    (-9309, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 9', 'Admin_ZZ1', v_s1, now() - interval '8 days', now() - interval '8 days', 'ขอดูสีเทา', null),
    (-9310, 'Facebook', 'Bebeplayofficial', 'bebeplay', 'ZZF ลูกค้า 10', null, null, now() - interval '2 hours', now() - interval '2 hours', 'ส่งต่างจังหวัดไหม', null);

  set local role authenticated;

  -- 3) preview ของ s1: เหตุผลข้ามทุกแบบ + แทนค่าตัวแปร
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send_preview(array[-9301, -9302, -9303, -9304, -9305, -9307, -9308, -9399]::bigint[], v_tpl, null, null);
  assert (select jsonb_object_agg(x ->> 'ms_id', coalesce(x ->> 'skip', 'ok')) from jsonb_array_elements(j) x)
         = '{"-9301": "ok", "-9302": "window_closed", "-9303": "ok", "-9304": "not_owner", "-9305": "not_owner",
             "-9307": "wrong_brand", "-9308": "no_room", "-9399": "not_found"}'::jsonb, format('s1 preview skips, got %s', j);
  assert (select array_agg((e.v ->> 'ms_id')::bigint order by e.n) from jsonb_array_elements(j) with ordinality e(v, n) where e.n <= 2) = array[-9303, -9301]::bigint[],
         format('sendable rooms first (ms_id order), got %s', j);
  select x into c from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9301';
  assert c ->> 'message' = 'สวัสดี ZZF ลูกค้า 1 จาก Bebeplayofficial โฆษณา VDO ทดสอบ สินค้า[]', format('-9301 message, got %s', c);
  assert c ->> 'provider' = 'Facebook' and c ->> 'chat_name' = 'ZZF ลูกค้า 1' and c ->> 'page' = 'Bebeplayofficial' and c ->> 'brand' = 'bebeplay',
         format('-9301 room fields, got %s', c);
  assert (select x ->> 'message' from jsonb_array_elements(j) x where x ->> 'ms_id' = '-9303') = 'สวัสดี  จาก Bebeplayofficial โฆษณา  สินค้า[]',
         format('-9303 (no name, no ad) message, got %s', j);
  assert not exists (select 1 from jsonb_array_elements(j) x where x ->> 'skip' is not null and x ->> 'message' is not null), 'skipped rooms have no message';
  -- ข้อความพิมพ์เอง: ไม่ตรวจแบรนด์ แทนค่าตัวแปรชุดเดียวกัน
  j := dsales.dsales_new_lead_send_preview(array[-9307]::bigint[], null, 'ทดสอบ {ชื่อ}', null);
  assert j -> 0 ->> 'skip' is null and j -> 0 ->> 'message' = 'ทดสอบ ZZF ลูกค้า 7', format('free text skips the brand check, got %s', j);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, '   ', null); exception when others then v_err := sqlerrm; end;
  assert v_err = 'message_required', format('no template + blank text, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], gen_random_uuid(), null, null); exception when others then v_err := sqlerrm; end;
  assert v_err = 'template_not_found', format('unknown template, got %s', v_err);
  v_err := null;
  begin perform dsales.dsales_new_lead_send_preview(array(select (-100000 - g)::bigint from generate_series(1, v_max + 1) g), null, 'x', null);
  exception when others then v_err := sqlerrm; end;
  assert v_err = 'batch_too_large', format('more than outreach_max_batch, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, 'x', v_s2); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('sales cannot send for someone else, got %s', v_err);

  -- 4) บันทึกของ s1: กติกา + สิทธิ์
  j := dsales.dsales_new_lead_log(-9301, 'chat', 'ตอบกลับแล้ว', 'ถามราคา', 'following');
  assert j ->> 'status' = 'following' and (j ->> 'last_rep_id')::uuid = v_s1 and j ->> 'last_contact_at' is not null, format('own room log, got %s', j);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9304, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('s1 on s2 room, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9305, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('sales on a room without owner, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9399, 'chat', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'not_found', format('room not in new leads, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9301, 'sms', 'x', null, 'following'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_type', format('type, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9301, 'chat', 'x', null, 'done'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_status', format('status, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9303, 'call', 'คุยแล้ว', null, 'callback'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'callback_required', format('callback needs a date, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9302, 'chat', 'x', '  ', 'lost'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'note_required', format('lost needs a note, got %s', v_err);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9306, 'chat', 'x', null, 'won', p_amount => -1); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_amount', format('negative amount, got %s', v_err);
  j := dsales.dsales_new_lead_log(-9306, 'call', 'คุยแล้ว', 'โอนแล้ว', 'won', p_bills => array['B-1', ' '], p_amount => 990, p_closed_at => date '2026-12-01');
  assert j ->> 'status' = 'won' and j -> 'closed_bills' = '["B-1"]'::jsonb and (j ->> 'closed_amount')::numeric = 990 and j ->> 'closed_at' = '2026-12-01',
         format('won keeps bills/amount/date, got %s', j);
  perform dsales.dsales_new_lead_log(-9302, 'chat', 'อ่านแล้วไม่ตอบ', 'ไม่สนใจแล้ว', 'lost');
  perform dsales.dsales_new_lead_log(-9309, 'chat', 'ตอบกลับแล้ว', 'ซื้อที่อื่น', 'lost');
  j := dsales.dsales_new_lead_log(-9303, 'call', 'คุยแล้ว', null, 'callback', p_callback => v_today, p_interest => ' คอก Homie ');
  assert (j ->> 'callback_date')::date = v_today and j ->> 'interest' = 'คอก Homie', format('callback today + interest, got %s', j);

  -- 5) หัวหน้า: ห้องของเซลล์ (rep = เจ้าของ), ห้องไม่มีเจ้าของ (rep = ตัวเอง), view-as
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform dsales.dsales_new_lead_log(-9301, 'call', 'คุยแล้ว', 'หัวหน้าโทรตาม', 'following');
  perform dsales.dsales_new_lead_log(-9305, 'chat', 'ตอบกลับแล้ว', null, 'following');
  perform dsales.dsales_new_lead_log(-9307, 'chat', 'ตอบกลับแล้ว', 'ในนาม s1', 'following', p_for => v_s1);
  v_err := null; begin perform dsales.dsales_new_lead_log(-9304, 'chat', 'x', null, 'following', p_for => v_s1); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('view-as s1 on s2 room, got %s', v_err);
  reset role;
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9301 order by created_at desc limit 1;
  assert r.rep_id = v_s1 and r.logged_by = v_admin, format('admin on s1 room: rep s1, logged_by admin, got %s', r);
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9305;
  assert r.rep_id = v_admin and r.logged_by is null, format('room without owner: rep admin, got %s', r);
  select rep_id, logged_by into r from dsales.dsales_new_lead_logs where ms_id = -9307;
  assert r.rep_id = v_s1 and r.logged_by = v_admin, format('view-as: rep s1, logged_by admin, got %s', r);
  select rep_id, logged_by, type, status_after, note into r from dsales.dsales_new_lead_logs where ms_id = -9306;
  assert r.rep_id = v_s1 and r.logged_by is null and r.type = 'call' and r.status_after = 'won' and r.note = 'โอนแล้ว', format('s1 own log, got %s', r);
  assert (select due from dsales.dsales_new_lead_logs where ms_id = -9303) = v_today, 'callback log keeps the due date';
  assert (select note from dsales.dsales_new_lead_logs where ms_id = -9303) is null, 'empty note stays null';

  -- 6) รายการ/ตัวกรอง/จำนวนของ s1
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  select array_agg(l.ms_id order by l.ordinality) into v_ids
    from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) with ordinality l where l.ms_id between -9399 and -9301;
  assert v_ids = array[-9308, -9301, -9303, -9307, -9309, -9302]::bigint[],
         format('won gone; clock rooms → none → lost (latest contact first), got %s', v_ids);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9301;
  assert r.follow_status = 'following' and r.last_rep_name = 'ZZ S1' and r.last_contact_at is not null and not r.queued,
         format('-9301 follow fields, got %s', r);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9303;
  assert r.follow_status = 'callback' and r.callback_date = v_today and r.interest = 'คอก Homie', format('-9303 follow fields, got %s', r);
  select * into r from dsales.dsales_new_leads_list('me', null, null, null, 200, 0) l where l.ms_id = -9308;
  assert r.follow_status = 'new' and r.last_contact_at is null and r.last_rep_name is null, format('-9308 no log = new, got %s', r);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'todo') with ordinality l;
  assert v_ids = array[-9308]::bigint[], format('todo, got %s', v_ids);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'TODAY') with ordinality l;
  assert v_ids = array[-9303]::bigint[], format('today (case-insensitive), got %s', v_ids);
  select array_agg(l.ms_id order by l.ordinality) into v_ids from dsales.dsales_new_leads_list('me', p_follow => 'closed') with ordinality l;
  assert v_ids = array[-9309, -9302]::bigint[], format('closed, got %s', v_ids);
  assert not exists (select 1 from dsales.dsales_new_leads_list('me', null, 'expired')), 'clock chip skips lost rooms (-9309 is lost)';
  v_err := null; begin perform dsales.dsales_new_leads_list('me', p_follow => 'x'); exception when others then v_err := sqlerrm; end;
  assert v_err = 'invalid_follow', format('p_follow, got %s', v_err);
  select * into r from dsales.dsales_new_leads_counts('me', null);
  assert (r.total, r.urgent, r.expired, r.hot, r.todo, r.today) = (6::bigint, 0::bigint, 0::bigint, 0::bigint, 1::bigint, 1::bigint),
         format('s1 counts, got %s', r);
  select max(l.total_count) into v_n from dsales.dsales_new_leads_list('me', null, null, null, 1, 0) l;
  assert v_n = 6, format('total_count, got %s', v_n);

  -- 7) ประวัติ: ใหม่สุดก่อน + ชื่อผู้บันทึกแทน · เซลล์อื่นอ่านไม่ได้
  select array_agg(h.result order by h.ordinality) as results, (array_agg(h.logged_by_name order by h.ordinality))[1] as first_by,
         (array_agg(h.logged_by order by h.ordinality))[2] as second_by, (array_agg(h.rep_name order by h.ordinality))[2] as second_rep
    into r from dsales.dsales_new_lead_history(-9301) with ordinality h;
  assert r.results = array['คุยแล้ว', 'ตอบกลับแล้ว'] and r.first_by = v_admin_name and r.second_by is null and r.second_rep = 'ZZ S1',
         format('history -9301 newest first, got %s', r);
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  v_err := null; begin perform dsales.dsales_new_lead_history(-9301); exception when others then v_err := sqlerrm; end;
  assert v_err = 'forbidden', format('s2 reads s1 history, got %s', v_err);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select count(*) from dsales.dsales_new_lead_history(-9301)) = 2, 'admin reads every room';
  j := dsales.dsales_new_lead_send_preview(array[-9304, -9305]::bigint[], null, 'x', null);
  assert (select count(*) from jsonb_array_elements(j) x where x ->> 'skip' is null) = 2, format('admin may send to any room, got %s', j);
  j := dsales.dsales_new_lead_send_preview(array[-9304]::bigint[], null, 'x', v_s1);
  assert j -> 0 ->> 'skip' = 'not_owner', format('admin view-as s1 on s2 room, got %s', j);

  -- 8) ส่งในโหมดทดสอบ: คิว kind new_lead ไม่มีเบอร์ · claim ไม่พังเมื่อไม่มีชื่อ/เบอร์ · ไม่เขียน log
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9303]::bigint[], null, 'ทดสอบ {ชื่อ}ค่ะ', null);
  assert (j ->> 'queued')::int = 1 and j -> 'skipped' = '[]'::jsonb and j ->> 'batch_id' is not null, format('test-mode send, got %s', j);
  v_b1 := (j ->> 'batch_id')::uuid;
  j := dsales.dsales_new_lead_send_preview(array[-9303]::bigint[], null, 'x', null);
  assert j -> 0 ->> 'skip' = 'already_queued', format('queued room, got %s', j);
  reset role;
  select * into r from dsales.dsales_outreach_queue where batch_id = v_b1;
  assert r.kind = 'new_lead' and r.phone_normalized is null and r.lead_id is null and r.ms_id = -9303 and r.chat_name is null
         and r.provider = 'Line' and r.message_text = 'ทดสอบ ค่ะ' and r.requested_by = v_s1 and r.status = 'queued', format('queue row, got %s', r);
  v_q := r.id;
  select * into r from dsales.dsales_outreach_batches where id = v_b1;
  assert r.kind = 'new_lead' and r.template_id is null and r.brand is null and r.total = 1 and r.requested_by = v_s1, format('batch row, got %s', r);
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'id')::uuid = v_q and (c ->> 'test_redirect')::boolean and (c ->> 'target_ms_id')::bigint = 999, format('claim test mode, got %s', c);
  assert c ->> 'message' = '[ทดสอบ → ห้อง -9303] ทดสอบ ค่ะ', format('prefix falls back to the room id, got %s', c ->> 'message');
  perform dsales.dsales_worker_report(v_q, 'sent', null, 'jst-t1');
  reset role;
  assert not exists (select 1 from dsales.dsales_new_lead_logs where outreach_id = v_q), 'test mode writes no new-lead log';
  assert (select status from dsales.dsales_new_lead_follow where ms_id = -9303) = 'callback', 'test mode keeps the follow status';

  -- 9) ส่งจริง: window_closed / closed · กรอบตาม setting · หัวหน้าส่งห้องไม่มีเจ้าของ
  update dsales.dsales_settings set value = 'false'::jsonb where key = 'outreach_test_mode';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9301, -9302, -9306]::bigint[], v_tpl, null, null);
  assert (j ->> 'queued')::int = 1 and j -> 'skipped' = '[{"ms_id": -9306, "reason": "closed"}, {"ms_id": -9302, "reason": "window_closed"}]'::jsonb,
         format('send skips, got %s', j);
  v_b2 := (j ->> 'batch_id')::uuid;
  j := dsales.dsales_new_lead_send_preview(array[-9301]::bigint[], null, 'x', null);
  assert j -> 0 ->> 'skip' = 'already_queued', format('-9301 already queued, got %s', j);
  reset role;
  select * into r from dsales.dsales_outreach_batches where id = v_b2;
  assert r.kind = 'new_lead' and r.template_id = v_tpl and r.brand = 'bebeplay' and r.total = 1 and jsonb_array_length(r.skipped) = 2,
         format('template batch, got %s', r);
  update dsales.dsales_settings set value = '168'::jsonb where key = 'new_lead_send_window_hours';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send_preview(array[-9302]::bigint[], v_tpl, null, null);
  assert j -> 0 ->> 'skip' is null, format('window follows new_lead_send_window_hours (168 h → 3-day room ok), got %s', j);
  reset role;
  update dsales.dsales_settings set value = '24'::jsonb where key = 'new_lead_send_window_hours';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  j := dsales.dsales_new_lead_send(array[-9310]::bigint[], null, 'สวัสดีค่ะ {ชื่อ}', null);
  assert (j ->> 'queued')::int = 1, format('admin sends to a room without owner, got %s', j);

  -- 10) worker ส่งจริง 2 รายการ (ลำดับไม่ตายตัว) → log + follow ของลูกค้าใหม่ ไม่มี interactions
  for i in 1..2 loop
    c := dsales.dsales_worker_claim('zz-w');
    assert c is not null and not (c ->> 'test_redirect')::boolean and (c ->> 'target_ms_id')::bigint = (c ->> 'ms_id')::bigint
           and (c ->> 'ms_id')::bigint in (-9301, -9310), format('claim %s, got %s', i, c);
    perform dsales.dsales_worker_report((c ->> 'id')::uuid, 'sent', null, 'jst-nl-' || i);
  end loop;
  assert dsales.dsales_worker_claim('zz-w') is null, 'nothing else queued';
  reset role;
  select * into r from dsales.dsales_new_lead_logs where ms_id = -9301 and outreach_id is not null;
  assert r.type = 'chat' and r.result = 'ส่งข้อความแล้ว' and r.note = 'สวัสดี ZZF ลูกค้า 1 จาก Bebeplayofficial โฆษณา VDO ทดสอบ สินค้า[]'
         and r.rep_id = v_s1 and r.logged_by is null and r.status_after = 'following', format('worker log -9301, got %s', r);
  select * into r from dsales.dsales_new_lead_follow where ms_id = -9310;
  assert r.status = 'following' and r.last_rep_id = v_admin and r.last_contact_at is not null, format('-9310 new → following, got %s', r);
  select * into r from dsales.dsales_new_lead_logs where ms_id = -9310;
  assert r.rep_id = v_admin and r.logged_by is null and r.outreach_id is not null, format('worker log -9310, got %s', r);
  assert not exists (select 1 from dsales.dsales_interactions i join dsales.dsales_outreach_queue q on q.id = i.outreach_id where q.kind = 'new_lead'),
         'new-lead sends never write dsales_interactions';
  assert (select count(*) from dsales.dsales_interactions where created_at = now()) = 0, 'no dsales_interactions row from this work';
  assert (select count(*) from dsales.dsales_leads where created_at = now()) = 0, 'no dsales_leads row from this work';

  -- 11) Direct Sale เดิม: แถว customer → interaction + ลีด following เหมือนเดิม, ไม่มี log ลูกค้าใหม่
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, created_by)
    values ('self', 'bebeplay', 'ZZ DS', '0899999361', '0899999361', v_s1, v_s1, now(), v_s1) returning id into v_lead;
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand) values (v_s1, v_tpl, 'bebeplay') returning id into v_dsb;
  insert into dsales.dsales_outreach_queue (batch_id, lead_id, phone_normalized, ms_id, provider, chat_name, message_text, requested_by)
    values (v_dsb, v_lead, '0899999361', 555, 'Line', 'ZZ DS', 'ds-1', v_s1) returning id into v_dsq;
  assert (select kind from dsales.dsales_outreach_queue where id = v_dsq) = 'customer'
     and (select kind from dsales.dsales_outreach_batches where id = v_dsb) = 'customer', 'old inserts default to kind customer';
  v_err := null;
  begin insert into dsales.dsales_outreach_queue (batch_id, phone_normalized, ms_id, message_text, requested_by) values (v_dsb, null, 556, 'x', v_s1);
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'customer row needs a phone';
  v_err := null;
  begin insert into dsales.dsales_outreach_queue (batch_id, kind, lead_id, ms_id, message_text, requested_by) values (v_dsb, 'new_lead', v_lead, 557, 'x', v_s1);
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'new_lead row has no lead';
  v_err := null;
  begin insert into dsales.dsales_outreach_batches (requested_by, template_id, brand) values (v_s1, null, 'bebeplay');
  exception when check_violation then v_err := 'check'; end;
  assert v_err = 'check', 'customer batch needs a template';
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  c := dsales.dsales_worker_claim('zz-w');
  assert (c ->> 'id')::uuid = v_dsq and c ->> 'message' = 'ds-1', format('Direct Sale claim, got %s', c);
  perform dsales.dsales_worker_report(v_dsq, 'sent', null, 'jst-ds');
  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  j := dsales.dsales_outreach_batches_mine(100, 0);
  assert exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid = v_dsb), 'Direct Sale batch listed on /outreach';
  assert not exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid in (v_b1, v_b2)), 'new-lead batches stay off /outreach';
  reset role;
  select * into r from dsales.dsales_interactions where outreach_id = v_dsq;
  assert r.lead_id = v_lead and r.type = 'chat' and r.result = 'ส่งข้อความผ่าน worker' and r.rep_id = v_s1, format('Direct Sale interaction, got %s', r);
  assert (select status from dsales.dsales_leads where id = v_lead) = 'following', 'Direct Sale lead new → following';
  assert not exists (select 1 from dsales.dsales_new_lead_logs where outreach_id = v_dsq), 'Direct Sale send writes no new-lead log';

  -- 12) หัวหน้า ทั้งทีม: counts = total ของ list · ห้องปิดการขายไม่อยู่ในรายการ
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select max(l.total_count) into v_n from dsales.dsales_new_leads_list('all', null, null, null, 1, 0) l;
  assert (select x.total from dsales.dsales_new_leads_counts('all', null) x) = v_n, format('all: counts.total = list total %s', v_n);
  assert not exists (select 1 from dsales.dsales_new_leads_list('all', null, null, 'ZZF ลูกค้า', 200, 0) l where l.ms_id = -9306), 'won room is gone';
  assert exists (select 1 from dsales.dsales_new_leads_list('all', null, null, 'ZZF ลูกค้า', 200, 0) l where l.ms_id = -9310 and l.follow_status = 'following'),
         'admin-sent room is following';
  reset role;
  insert into _r values ('all_total', v_n::text), ('s1_order', '-9308,-9301,-9303,-9307,-9309,-9302');
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 36_new_lead_follow' from _r;
rollback;
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: MCP `execute_sql` (`project_id = nroyacasuchqniaiuirk`) ด้วยเนื้อไฟล์ทั้งไฟล์
Expected: ERROR `dsales_new_lead_follow missing` (assert แรก) · ถ้าล้มด้วยเหตุอื่น (เช่น syntax) → แก้ test แล้วรันใหม่จนล้มด้วยเหตุผลนี้

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/36_new_lead_follow.sql
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "test(db): new-lead follow-up log, send and worker report" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Migration

**Files:**
- Create: `supabase/migrations/20261204120000_dsales_new_lead_follow.sql`

ฟังก์ชันเดิม 4 ตัว (`dsales_worker_claim`, `dsales_worker_report`, `dsales_outreach_plan`, `dsales_outreach_batches_mine`) คัดจาก `pg_get_functiondef` ของ DB จริง (2026-12-04) แล้วแก้เฉพาะบรรทัดที่มี `-- NEW` (บรรทัดเดิมอยู่ในคอมเมนต์ `-- OLD:`) — rollback = เอานิยามเดิมกลับตามคอมเมนต์ · ก่อนเขียนให้รัน `select pg_get_functiondef('dsales.dsales_worker_report(uuid,text,text,text)'::regprocedure);` (และอีก 3 ตัว: `dsales_worker_claim(text)`, `dsales_outreach_plan(text[],uuid,uuid)`, `dsales_outreach_batches_mine(integer,integer)`) ดูอีกครั้ง ถ้านิยามจริงต่างจากส่วนที่ไม่ได้ทำเครื่องหมาย `-- NEW` ข้างล่าง → หยุดและรายงานผู้ใช้ (มีคนแก้ฟังก์ชันหลังเขียนแผน)

- [ ] **Step 1: เขียน migration**

```sql
-- dsales: ติดตามลูกค้าใหม่ — บันทึกการติดต่อ + ส่งข้อความผ่าน worker บนแท็บ "ลูกค้าใหม่"
-- spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md · แผน docs/superpowers/plans/2026-12-04-new-leads-follow-up.md
-- ข้อห้าม: ไม่สร้างแถว dsales_leads และไม่เขียน dsales_interactions (ค่าคอม Direct Sale) — ข้อมูลติดตามอยู่ในตารางแยก ผูก ms_id
-- 1) setting new_lead_send_window_hours = 24
-- 2) ตาราง dsales_new_lead_follow / dsales_new_lead_logs (ภายใน: RLS เปิด ไม่มี policy ไม่มี grant)
-- 3) คิว/ชุดส่ง: คอลัมน์ kind ('customer' = Direct Sale เดิม | 'new_lead') · เบอร์ / template / brand เป็น null ได้เฉพาะ new_lead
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
--   d) delete from dsales.dsales_outreach_queue where kind = 'new_lead'; delete from dsales.dsales_outreach_batches where kind = 'new_lead';
--      drop index dsales.dsales_outreach_queue_ms_pending_idx;
--      alter table dsales.dsales_outreach_queue drop constraint dsales_outreach_queue_shape_chk, drop constraint dsales_outreach_queue_kind_chk,
--        alter column phone_normalized set not null, drop column kind;
--      alter table dsales.dsales_outreach_batches drop constraint dsales_outreach_batches_shape_chk, drop constraint dsales_outreach_batches_kind_chk,
--        alter column template_id set not null, alter column brand set not null, drop column kind;
--   e) drop table dsales.dsales_new_lead_logs; drop table dsales.dsales_new_lead_follow;
--      delete from dsales.dsales_settings where key = 'new_lead_send_window_hours';

-- 1) ห้อง Facebook/Instagram ต้องมีข้อความลูกค้าภายในกี่ชั่วโมงจึงส่งได้ (spec ข้อ 6: เริ่ม 24 ทดสอบจริงแล้วค่อยขยายเป็น 168)
insert into dsales.dsales_settings (key, value) values ('new_lead_send_window_hours', '24'::jsonb) on conflict (key) do nothing;

-- 2) ตารางติดตาม (ไม่มี FK ไป dsales_new_leads: ห้องหลุดจาก Segment หลัง 30 วันแต่ประวัติต้องอยู่)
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

-- 3) คิว/ชุดส่งเดิมรองรับห้องที่ไม่มีเบอร์ (แถวเดิมทั้งหมด = customer)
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
    closed_bills = excluded.closed_bills, closed_amount = excluded.closed_amount, closed_at = excluded.closed_at,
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
-- is_today = นัดวันนี้หรือเลยนัด (เวลาไทย) · queued = มีข้อความลูกค้าใหม่รอส่ง/กำลังส่ง
create function dsales.dsales_new_leads_scoped(p_mode text, p_uid uuid, p_brand text, p_now timestamptz default now())
returns table(ms_id bigint, channel text, page text, brand text, name text, owner_tag text, owner_id uuid,
              first_customer_at timestamptz, last_customer_at timestamptz, last_customer_text text, post_id text, ad_title text,
              stage text, stage_tag text, win text, hours_left numeric, silent_days integer, sort_rank integer,
              follow_status text, callback_date date, interest text, last_contact_at timestamptz, last_rep_id uuid,
              queued boolean, is_closed boolean, is_today boolean)
language sql stable security definer set search_path = dsales, public as $$
  with cfg as (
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
                 where q.ms_id = n.ms_id and q.kind = 'new_lead' and q.status in ('queued', 'sending')),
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
```

- [ ] **Step 2: Commit ไฟล์ migration (ยังไม่ apply)**

```bash
git add supabase/migrations/20261204120000_dsales_new_lead_follow.sql
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(db): new-lead follow tables, send queue kind and follow-up RPCs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Dry run (ธุรกรรมเดียว rollback)

**Files:** ไม่มี

- [ ] **Step 1: migration + test 36 ในธุรกรรมเดียว**

Run: MCP `execute_sql` (`project_id = nroyacasuchqniaiuirk`) ด้วย `begin;` + เนื้อ migration ทั้งไฟล์ + เนื้อ `36_new_lead_follow.sql` **ตัดบรรทัด `begin;` แรกและ `rollback;` สุดท้ายของ test ออก** + `rollback;`
Expected: แถวผลลัพธ์ `all_total=<N>, s1_order=-9308,-9301,-9303,-9307,-9309,-9302 | OK 36_new_lead_follow`
- assert ล้ม → แก้ migration (หรือ test ถ้า test ผิดจริง) แล้ว dry run ใหม่ · ห้ามไป Task 4 จนกว่าจะผ่าน
- dry run อยู่ในธุรกรรมที่ rollback จึงไม่เปลี่ยน DB จริง

- [ ] **Step 2: dry run กับ test 34 และ 35** (list/counts ใหม่ต้องไม่ทำของเดิมพัง)

Run: `execute_sql` แบบเดียวกัน 2 ครั้ง (ครั้งละ 1 test): `begin;` + migration + เนื้อ `34_new_leads.sql` (ตัด begin/rollback) + `rollback;` → `... | OK 34_new_leads` · แล้วกับ `35_new_leads_stage.sql` → `... | OK 35_new_leads_stage`

- [ ] **Step 3: ถ้าแก้ migration ใน Step 1–2** ให้ commit การแก้:

```bash
git add supabase/migrations/20261204120000_dsales_new_lead_follow.sql supabase/tests/36_new_lead_follow.sql
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "fix(db): new-lead follow-up dry-run fixes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: STOP — ขออนุญาตผู้ใช้ แล้ว apply

**Files:** ไม่มี

- [ ] **Step 1: ถามผู้ใช้ก่อน `apply_migration`** บอกให้ครบ:
  - สร้างตารางภายใน 2 ตาราง (`dsales_new_lead_follow`, `dsales_new_lead_logs`) + setting `new_lead_send_window_hours = 24`
  - แก้ตารางคิวเดิม: เพิ่ม `kind`, เบอร์/template/brand เป็น null ได้เฉพาะแถว `new_lead` (แถวเดิมทั้งหมดเป็น `customer` ค่าเดิมไม่เปลี่ยน)
  - แก้ฟังก์ชัน worker 2 ตัว (`dsales_worker_claim` 1 บรรทัด, `dsales_worker_report` เพิ่มกิ่ง new_lead) และของ Direct Sale 2 ตัว (`{โฆษณา}` = ว่าง, หน้า `/outreach` แสดงเฉพาะชุด Direct Sale) — worker ที่รันอยู่ไม่ต้องรีสตาร์ท
  - drop + create `dsales_new_leads_list` / `_counts` (เว็บ production ที่ยังไม่ deploy ยังเรียกได้: `p_follow` ต่อท้ายและมีค่าเริ่มต้น · ห้องที่ไม่มีบันทึกเป็น `new` ทั้งหมด จึงรายการเดิมไม่เปลี่ยน)
  - ผล dry run จาก Task 3

  แล้ว**รอคำตอบ "ได้"** — ผู้ใช้ไม่อนุญาต = หยุดแผนตรงนี้ (งานเว็บ Task 6 เป็นต้นไปทำต่อในโหมด fixture ได้ แต่ห้าม merge)

- [ ] **Step 2: Apply**

MCP `apply_migration` (`project_id = "nroyacasuchqniaiuirk"`, `name = "dsales_new_lead_follow"`, query = ไฟล์ `supabase/migrations/20261204120000_dsales_new_lead_follow.sql` ทั้งไฟล์)
Expected: สำเร็จ ไม่มี error

---

### Task 5: test หลัง apply + regression

**Files:** ไม่มี

- [ ] **Step 1: test ใหม่และ test ของแท็บลูกค้าใหม่** (1 ไฟล์ / 1 ครั้ง `execute_sql`, เนื้อไฟล์ทั้งไฟล์)

1. `supabase/tests/36_new_lead_follow.sql` → `... | OK 36_new_lead_follow`
2. `supabase/tests/34_new_leads.sql` → `... | OK 34_new_leads`
3. `supabase/tests/35_new_leads_stage.sql` → `... | OK 35_new_leads_stage`

- [ ] **Step 2: regression ของคิวส่ง / worker / Direct Sale** (1 ไฟล์ / 1 ครั้ง, ห้ามรัน 04/04b)

ทีละไฟล์ ทุกไฟล์ต้องจบโดยไม่มี ERROR (แถวสุดท้ายแบบ `OK <ชื่อ>` ของไฟล์นั้น):
`08_outreach_tables.sql`, `08b_templates.sql`, `08c_outreach_room.sql`, `08d_outreach_enqueue.sql`, `08e_outreach_batches.sql`, `08f_worker_rpcs.sql`, `08g_worker_settings.sql`, `15_meta_window.sql`, `17_reset_trial_data.sql`, `18_admin_send_on_behalf.sql`, `20_exclude_cs_b2b.sql`, `23_admin_view_as.sql`, `28_worker_primary_standby.sql`, `32_rfm_config.sql`

- ไฟล์ไหนล้ม: อ่าน assert — ถ้าเป็นผลจาก migration นี้ (เช่น test เดิมตรวจ `phone_normalized` not null หรือรายชื่อคอลัมน์ของคิว) **หยุดรายงานผู้ใช้** พร้อมทางเลือก (แก้ test ให้ตรง schema ใหม่ หรือ rollback ตามหัวไฟล์ migration) ห้ามแก้ test เดิมเองโดยไม่ถาม

- [ ] **Step 3: ตรวจของจริง**

Run: `select kind, count(*) from dsales.dsales_outreach_queue group by kind;` → มีแต่ `customer`
Run: `select value from dsales.dsales_settings where key = 'new_lead_send_window_hours';` → `24`
Run: `select count(*) from dsales.dsales_new_lead_follow;` → `0`

---

### Task 6: type + RPC wrapper + ข้อความ error

**Files:**
- Modify: `lib/api/types.ts`
- Modify: `lib/api/rpc.ts`
- Modify: `lib/api/errors.ts`
- Modify: `lib/api/rpc.test.ts`
- Modify: `components/newLeads/NewLeadsPanel.tsx` (ชั่วคราว 1 บรรทัด ให้ typecheck ผ่าน)

- [ ] **Step 1: เขียน test ของ wrapper ก่อน**

ใน `lib/api/rpc.test.ts` แก้ import บรรทัด `import { … } from './rpc';` ให้มีชื่อใหม่ (เรียงตามตัวอักษรในบรรทัดเดิม):

```ts
import {
  addMember, cancelOutreach, claimCustomer, enqueueOutreach, findWorkerRooms, getBaseCustomers, getMe, getNewLeadHistory, getNewLeads, getRoomsForPhones,
  getOutreachBatch, getOutreachBatches, getRfmConfig, getRfmMap, getTemplates, getWorkerStatus, logContact, logNewLead, previewNewLeadSend, previewOutreach,
  saveTemplate, sendNewLeads, setCampaignClaimMode, setWorkerSettings,
} from './rpc';
```

ต่อท้ายไฟล์:

```ts
describe('new-lead follow-up RPCs (spec 2026-12-04-new-leads-follow-up ข้อ 4)', () => {
  beforeEach(() => rpc.mockResolvedValue({ data: [], error: null }));
  it('getNewLeads passes p_follow ("" = null) after p_stage', async () => {
    await getNewLeads({ owner: 'me', brand: null, window: '', stage: '', follow: 'today', search: ' แพร ', offset: 50 });
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_leads_list', {
      p_owner: 'me', p_brand: null, p_window: null, p_search: 'แพร', p_limit: 50, p_offset: 50, p_stage: null, p_follow: 'today',
    });
    await getNewLeads({ owner: 'all', brand: 'bebeplay', window: 'urgent', stage: 'hot', follow: '', search: '', offset: 0 });
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_leads_list', {
      p_owner: 'all', p_brand: 'bebeplay', p_window: 'urgent', p_search: null, p_limit: 50, p_offset: 0, p_stage: 'hot', p_follow: null,
    });
  });
  it('logNewLead: ms_id as a number, every argument by name, p_for only for view-as', async () => {
    const x = {
      msId: '990001', type: 'call' as const, result: 'คุยแล้ว', note: 'นัดโทรกลับ', status: 'callback' as const, callback: '2026-11-05',
      interest: 'คอก Homie', bills: [], amount: null, closedAt: null,
    };
    await logNewLead(x);
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_log', {
      p_ms: 990001, p_type: 'call', p_result: 'คุยแล้ว', p_note: 'นัดโทรกลับ', p_status: 'callback', p_callback: '2026-11-05',
      p_interest: 'คอก Homie', p_bills: [], p_amount: null, p_closed_at: null,
    });
    await logNewLead({ ...x, status: 'won', callback: null, bills: ['B-1'], amount: 990, closedAt: '2026-11-04' }, 'r1');
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_log', {
      p_ms: 990001, p_type: 'call', p_result: 'คุยแล้ว', p_note: 'นัดโทรกลับ', p_status: 'won', p_callback: null,
      p_interest: 'คอก Homie', p_bills: ['B-1'], p_amount: 990, p_closed_at: '2026-11-04', p_for: 'r1',
    });
  });
  it('history / preview / send', async () => {
    await getNewLeadHistory('990002');
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_history', { p_ms: 990002 });
    await previewNewLeadSend(['990001', '990004'], null, '  สวัสดีค่ะ {ชื่อ} ');
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_send_preview', { p_ms: [990001, 990004], p_template: null, p_text: 'สวัสดีค่ะ {ชื่อ}' });
    await previewNewLeadSend(['990001'], 'tpl-bebe-1', '   ', 'r1');
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_send_preview', { p_ms: [990001], p_template: 'tpl-bebe-1', p_text: null, p_for: 'r1' });
    rpc.mockResolvedValueOnce({ data: { batch_id: 'B1', queued: 1, skipped: [] }, error: null });
    await expect(sendNewLeads(['990001'], 'tpl-bebe-1', 'สวัสดีค่ะ')).resolves.toEqual({ batch_id: 'B1', queued: 1, skipped: [] });
    expect(rpc).toHaveBeenLastCalledWith('dsales_new_lead_send', { p_ms: [990001], p_template: 'tpl-bebe-1', p_text: 'สวัสดีค่ะ' });
  });
  it('maps the new error tokens to Thai', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'note_required' } });
    await expect(logNewLead({
      msId: '1', type: 'chat', result: 'x', note: '', status: 'lost', callback: null, interest: '', bills: [], amount: null, closedAt: null,
    })).rejects.toThrow('ใส่เหตุผลในหมายเหตุก่อนบันทึก');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'message_required' } });
    await expect(sendNewLeads(['1'], null, '')).rejects.toThrow('พิมพ์ข้อความหรือเลือก template ก่อนส่ง');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'invalid_follow' } });
    await expect(getNewLeads({ owner: 'me', brand: null, window: '', stage: '', follow: 'x', search: '', offset: 0 })).rejects.toThrow('ตัวกรองการติดตามไม่ถูกต้อง');
  });
});
```

- [ ] **Step 2: รัน test ให้ล้ม**

Run: `npx vitest run lib/api/rpc.test.ts`
Expected: FAIL — `getNewLeadHistory` / `logNewLead` / `previewNewLeadSend` / `sendNewLeads` ไม่ได้ export (และ `follow` ไม่อยู่ใน type ของ `getNewLeads`)

- [ ] **Step 3: type ใน `lib/api/types.ts`**

แทนบล็อกตั้งแต่ `export interface NewLeadRowJson {` จนถึงบรรทัด `export interface NewLeadCountsJson …` (2 interface เดิม) ด้วย:

```ts
/**
 * follow_* = สถานะติดตามของห้อง (dsales_new_lead_follow — ไม่มีบันทึก = new) · ฟิลด์ follow เป็น optional:
 * ข้อมูลตัวอย่าง/แถวเก่าที่ไม่มีฟิลด์ = ยังไม่ติดตาม · queued = มีข้อความลูกค้าใหม่รอส่ง/กำลังส่ง
 */
export interface NewLeadRowJson {
  ms_id: number | string; channel: string; page: string | null; brand: string | null; name: string | null;
  owner_tag: string | null; owner_id: string | null; first_customer_at: string; last_customer_at: string;
  last_customer_text: string | null; post_id: string | null; ad_title: string | null;
  stage: NewLeadStage | null; stage_tag: string | null;
  win: NewLeadWindow; hours_left: number | string | null; silent_days: number;
  follow_status?: LeadStatus; callback_date?: string | null; interest?: string | null; last_contact_at?: string | null;
  last_rep_name?: string | null; queued?: boolean;
  total_count: number | string;
}
/** todo = ยังไม่ติดต่อ · today = นัดวันนี้หรือเลยนัด (urgent / expired ไม่นับห้องไม่สนใจ/ติดต่อไม่ได้) */
export interface NewLeadCountsJson {
  total: number | string; urgent: number | string; expired: number | string; hot: number | string; todo?: number | string; today?: number | string;
}
/** แถว dsales_new_lead_follow ที่ dsales_new_lead_log คืน */
export interface NewLeadFollowJson {
  ms_id: number | string; status: LeadStatus; callback_date: string | null; interest: string | null; closed_bills: string[];
  closed_amount: number | string | null; closed_at: string | null; last_contact_at: string | null; last_rep_id: string | null; updated_at: string;
}
/** แถวของ dsales_new_lead_history (ใหม่สุดก่อน) · logged_by = หัวหน้าที่บันทึกแทน (null = เซลล์บันทึกเอง) · outreach_id = แถวที่ worker ส่ง */
export interface NewLeadLogJson {
  id: string; type: ContactType; result: string | null; note: string | null; status_after: LeadStatus; due: string | null;
  rep_id: string; rep_name: string | null; logged_by: string | null; logged_by_name: string | null; outreach_id: string | null; created_at: string;
}
/** โหมด fixture: บันทึกของทุกห้องใน state เดียว (state.newLeadLogsDemo) */
export type NewLeadDemoLogJson = NewLeadLogJson & { ms_id: string };
/** เหตุผลที่ห้องไม่เข้าคิว (dsales_new_lead_send_plan) */
export type NewLeadSendSkip = 'not_found' | 'not_owner' | 'closed' | 'wrong_brand' | 'already_queued' | 'no_room' | 'window_closed';
export interface NewLeadPreviewRow {
  ms_id: number | string; name: string | null; brand: string | null; page: string | null; provider: string | null; chat_name: string | null;
  message: string | null; skip: NewLeadSendSkip | null;
}
/** batch_id = null เมื่อไม่มีห้องเข้าคิวเลย */
export interface NewLeadSendResult { batch_id: string | null; queued: number; skipped: Array<{ ms_id: number | string; reason: NewLeadSendSkip }> }
```

(`LeadStatus` และ `ContactType` ประกาศอยู่ต้นไฟล์ `types.ts` แล้ว)

- [ ] **Step 4: wrapper ใน `lib/api/rpc.ts`**

เพิ่ม `NewLeadFollowJson, NewLeadLogJson, NewLeadPreviewRow, NewLeadSendResult,` ใน `import type { … } from './types';` (ต่อจาก `NewLeadCountsJson, NewLeadRowJson,`) แล้วแทนฟังก์ชัน `getNewLeads` เดิม (3 บรรทัดคอมเมนต์ + ฟังก์ชัน) ด้วย:

```ts
/** owner: 'me' | 'all' | 'none' | uuid ของเซลล์ (หัวหน้า) — ดู ownerParam ใน lib/domain/newLeads.ts */
/** stage: '' | 'hot' | 'warm' | 'cold' | 'none' · follow: '' | 'todo' | 'today' | 'closed' — ส่งตามชื่อ ('' = null) */
export const getNewLeads = (o: { owner: string; brand: string | null; window: string; stage: string; follow: string; search: string; offset: number }) =>
  call<NewLeadRowJson[]>('dsales_new_leads_list', {
    p_owner: o.owner, p_brand: o.brand || null, p_window: o.window || null, p_search: o.search.trim() || null, p_limit: PAGE, p_offset: o.offset,
    p_stage: o.stage || null, p_follow: o.follow || null,
  });
```

ต่อท้ายส่วน `/* ---------- ลูกค้าใหม่ ---------- */` (หลัง `getNewLeadCounts`):

```ts
/** บันทึกการติดต่อของห้องลูกค้าใหม่ (ไม่ใช่ dsales_log — ไม่เข้า Direct Sale / ค่าคอม) · closedAt null = วันนี้ (เวลาไทย) ฝั่ง SQL */
export interface NewLeadLogInput {
  msId: string; type: ContactType; result: string; note: string; status: LeadStatus;
  callback: string | null; interest: string; bills: string[]; amount: number | null; closedAt: string | null;
}
/** forUser = หัวหน้าบันทึกในนามเซลล์คนนั้น (view-as) */
export const logNewLead = (x: NewLeadLogInput, forUser?: string | null) =>
  call<NewLeadFollowJson>('dsales_new_lead_log', {
    p_ms: Number(x.msId), p_type: x.type, p_result: x.result, p_note: x.note, p_status: x.status, p_callback: x.callback,
    p_interest: x.interest, p_bills: x.bills, p_amount: x.amount, p_closed_at: x.closedAt, ...(forUser ? { p_for: forUser } : {}),
  });
export const getNewLeadHistory = (msId: string) => call<NewLeadLogJson[]>('dsales_new_lead_history', { p_ms: Number(msId) });
/** ข้อความที่พิมพ์ชนะ template (template id ใช้ตรวจแบรนด์ + เก็บใน batch) · ข้อความว่าง = null */
const newLeadSendArgs = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) => ({
  p_ms: msIds.map(Number), p_template: templateId || null, p_text: text.trim() || null, ...(forUser ? { p_for: forUser } : {}),
});
export const previewNewLeadSend = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) =>
  call<NewLeadPreviewRow[]>('dsales_new_lead_send_preview', newLeadSendArgs(msIds, templateId, text, forUser));
export const sendNewLeads = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) =>
  call<NewLeadSendResult>('dsales_new_lead_send', newLeadSendArgs(msIds, templateId, text, forUser));
```

- [ ] **Step 5: ข้อความ error ใน `lib/api/errors.ts`**

ก่อนเพิ่มให้ตรวจว่าไม่มี key ซ้ำ: `Select-String -Path lib/api/errors.ts -Pattern "invalid_follow|invalid_type|callback_required|note_required|invalid_amount|message_required"` → ต้องไม่พบ · แล้วเพิ่มต่อจาก `invalid_stage: …,` (ก่อน `};`):

```ts
  // ติดตามลูกค้าใหม่ (dsales_new_lead_log / _send / p_follow)
  invalid_follow: 'ตัวกรองการติดตามไม่ถูกต้อง',
  invalid_type: 'ช่องทางการติดต่อไม่ถูกต้อง',
  callback_required: 'เลือกวันที่นัดติดต่อก่อนบันทึก',
  note_required: 'ใส่เหตุผลในหมายเหตุก่อนบันทึก',
  invalid_amount: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ',
  message_required: 'พิมพ์ข้อความหรือเลือก template ก่อนส่ง',
```

- [ ] **Step 6: ให้ `NewLeadsPanel` ยัง compile (ชั่วคราว — Task 10 แทนทั้งไฟล์)**

ใน `components/newLeads/NewLeadsPanel.tsx` แก้บรรทัด
`getNewLeads({ owner, brand: b || null, window: win, stage, search: qKey, offset: page * PAGE })`
เป็น
`getNewLeads({ owner, brand: b || null, window: win, stage, follow: '', search: qKey, offset: page * PAGE })`

- [ ] **Step 7: รัน test + typecheck**

Run: `npx vitest run lib/api/rpc.test.ts` → PASS
Run: `npm run typecheck` → ไม่มี error

- [ ] **Step 8: Commit**

```bash
git add lib/api/types.ts lib/api/rpc.ts lib/api/errors.ts lib/api/rpc.test.ts components/newLeads/NewLeadsPanel.tsx
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): RPC wrappers for new-lead log, history and send" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: domain — สถานะติดตาม, ชิป, ฟอร์ม, ส่งข้อความ (pure functions)

**Files:**
- Modify: `lib/domain/newLeads.ts` + `lib/domain/newLeads.test.ts`
- Create: `lib/domain/newLeadFollow.ts` + `lib/domain/newLeadFollow.test.ts`
- Modify: `lib/domain/outreach.ts` + `lib/domain/outreach.test.ts`

- [ ] **Step 1: test ของ `newLeads.ts` (แก้ของเดิม 3 จุด + describe ใหม่)**

ใน `lib/domain/newLeads.test.ts`:

1. import เพิ่ม `FOLLOW_CHIPS, isDueToday,` ในบรรทัด import จาก `./newLeads`
2. ใน `describe('mapNewLeadCounts'` แทน 2 บรรทัด expect เดิมด้วย:

```ts
    expect(mapNewLeadCounts({ total: '5', urgent: 2, expired: '1', hot: '3' })).toEqual({ total: 5, urgent: 2, expired: 1, hot: 3, todo: 0, today: 0 });
    expect(mapNewLeadCounts({ total: 5, urgent: 2, expired: 1, hot: 3, todo: '4', today: 1 })).toMatchObject({ todo: 4, today: 1 });
    expect(mapNewLeadCounts(null)).toEqual({ total: 0, urgent: 0, expired: 0, hot: 0, todo: 0, today: 0 });
```

3. ใน `describe('demoNewLeads (โหมด fixture)'` แก้ `{ total: 5, urgent: 1, expired: 2, hot: 2 }` ทั้ง 2 ที่ (test `all: …` และ `counts ignore …`) เป็น `{ total: 5, urgent: 1, expired: 2, hot: 2, todo: 5, today: 0 }`

4. ต่อท้ายไฟล์:

```ts
describe('follow status (สถานะติดตามของลูกค้าใหม่)', () => {
  const today = '2026-11-04';
  const rows = [
    row({ ms_id: 1, owner_id: 'r4', win: 'open', hours_left: 100, follow_status: 'callback', callback_date: '2026-11-04',
      interest: ' คอก ', last_contact_at: '2026-11-03T09:00:00Z', last_rep_name: ' Dev MPD ' }),
    row({ ms_id: 2, owner_id: 'r4', win: 'urgent', hours_left: 10 }),
    row({ ms_id: 3, owner_id: 'r4', win: 'urgent', hours_left: 5, follow_status: 'lost', last_contact_at: '2026-11-01T09:00:00Z' }),
    row({ ms_id: 4, owner_id: 'r4', channel: 'Line', win: 'none', hours_left: null, follow_status: 'unreachable', last_contact_at: '2026-11-02T09:00:00Z' }),
    row({ ms_id: 5, owner_id: 'r4', win: 'open', hours_left: 50, follow_status: 'won' }),
    row({ ms_id: 6, owner_id: 'r4', channel: 'Line', win: 'none', hours_left: null, follow_status: 'callback', callback_date: '2026-11-02', queued: true }),
  ];
  const base = { owner: 'me', meId: 'r4', brand: null, window: '', q: '', page: 0, today };
  const ids = (o: { follow?: string; window?: string } = {}) => demoNewLeads(rows, { ...base, ...o }).rows.map((x) => x.msId);
  it('maps the follow fields (no log = new)', () => {
    expect(mapNewLead(rows[0])).toMatchObject({
      followStatus: 'callback', callbackDate: '2026-11-04', interest: 'คอก', lastContactAt: '2026-11-03T16:00', lastRepName: 'Dev MPD', queued: false,
    });
    expect(mapNewLead(rows[5]).queued).toBe(true);
    expect(mapNewLead(row({}))).toMatchObject({
      followStatus: 'new', callbackDate: null, interest: null, lastContactAt: null, lastContactMs: 0, lastRepName: null, queued: false,
    });
    expect(mapNewLead(row({ follow_status: 'x' as never })).followStatus).toBe('new');
  });
  it('won rooms leave the list; lost / unreachable go last, latest contact first', () => {
    expect(ids()).toEqual(['2', '1', '6', '4', '3']);
  });
  it('follow chips: todo = new, today = callback due today or overdue, closed = lost + unreachable', () => {
    expect(ids({ follow: 'todo' })).toEqual(['2']);
    expect(ids({ follow: 'today' })).toEqual(['1', '6']);
    expect(ids({ follow: 'CLOSED' })).toEqual(['4', '3']);
    expect(isDueToday(mapNewLead(rows[0]), '2026-11-03')).toBe(false);
  });
  it('clock chips skip closed rooms; counts skip won and closed rooms in urgent / expired', () => {
    expect(ids({ window: 'urgent' })).toEqual(['2']);
    expect(ids({ window: 'expired' })).toEqual([]);
    expect(demoNewLeads(rows, base).counts).toEqual({ total: 5, urgent: 1, expired: 0, hot: 0, todo: 1, today: 2 });
  });
  it('follow chips: labels and counts', () => {
    expect(FOLLOW_CHIPS.map((c) => [c.value, c.label, c.count])).toEqual([
      ['todo', 'ยังไม่ได้ตาม', 'todo'], ['today', 'นัดวันนี้', 'today'], ['closed', 'ไม่สนใจ/ติดต่อไม่ได้', null],
    ]);
    expect(newLeadsFiltered({ win: '', stage: '', follow: 'todo', q: '', isAdmin: false, forUser: null, pick: '' })).toBe(true);
    expect(newLeadsFiltered({ win: '', stage: '', follow: '', q: '', isAdmin: false, forUser: null, pick: '' })).toBe(false);
  });
});
```

- [ ] **Step 2: รัน test ให้ล้ม**

Run: `npx vitest run lib/domain/newLeads.test.ts`
Expected: FAIL — `FOLLOW_CHIPS` / `isDueToday` ไม่มี, counts ไม่มี `todo`/`today`

- [ ] **Step 3: แทนทั้งไฟล์ `lib/domain/newLeads.ts`**

```ts
import type { LeadStatus, NewLeadCountsJson, NewLeadRowJson, NewLeadStage, NewLeadWindow, Rep } from '@/lib/api/types';
import { PAGE, STATUS, type Platform } from '@/lib/constants';
import { localStamp } from '@/lib/format';

// ลูกค้าใหม่ (แท็บใน /mine) — สถานะนาฬิกามาจาก SQL (dsales_new_leads_scoped) ฝั่งเว็บแค่จัดรูปข้อความ
// spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md ข้อ 3
// สถานะติดตาม (บันทึก/ส่งข้อความ): spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md ข้อ 3, 5

/**
 * name = ชื่อที่แสดง ("ไม่ระบุชื่อ" เมื่อห้องไม่มีชื่อ) · chatName = ชื่อแชตจริง ('' = ไม่มี; ใช้คัดลอก/ค้นหา)
 * lastAt = เวลาไทย 'YYYY-MM-DDTHH:MM' (localStamp) · lastMs = epoch ms ของ last_customer_at ใช้เรียงให้ตรงกับ SQL
 * stage / stageTag = สถานะดีลจาก tag ห้อง hot_* / warm_* / cold_* (dsales_deal_stage) — ไม่เกี่ยวกับกลุ่ม RFM Hot/Warm/Cold
 * followStatus = สถานะติดตามในเว็บ (ไม่มีบันทึก = new) · lastContactAt = เวลาไทยของการติดต่อล่าสุด · queued = มีข้อความรอส่ง
 */
export interface NewLead {
  msId: string; channel: string; platform: Platform; page: string; brand: string | null; name: string; chatName: string;
  ownerTag: string | null; ownerId: string | null; lastAt: string; lastMs: number; lastText: string; postId: string | null; adTitle: string | null;
  stage: NewLeadStage | null; stageTag: string | null;
  win: NewLeadWindow; hoursLeft: number | null; silentDays: number;
  followStatus: LeadStatus; callbackDate: string | null; interest: string | null; lastContactAt: string | null; lastContactMs: number;
  lastRepName: string | null; queued: boolean;
}
export interface NewLeadCounts { total: number; urgent: number; expired: number; hot: number; todo: number; today: number }
export type NewLeadWindowFilter = '' | 'urgent' | 'expired';
/** p_stage ของ RPC: '' = ทุกสถานะ · none = ยังไม่มีสถานะดีล */
export type NewLeadStageFilter = '' | NewLeadStage | 'none';
/** p_follow ของ RPC: todo = ยังไม่ติดต่อ · today = นัดวันนี้/เลยนัด · closed = ไม่สนใจ + ติดต่อไม่ได้ */
export type NewLeadFollowFilter = '' | 'todo' | 'today' | 'closed';
export type MineTab = 'old' | 'new';

/** iim_sessions.channel → ไอคอนช่องทาง */
const CHANNEL_PLATFORM: Readonly<Record<string, Platform>> = {
  Facebook: 'facebook', Instagram: 'instagram', Line: 'line', TikTok: 'tiktok', WebChat: 'website', Shopee: 'shopee', Lazada: 'lazada',
};

export const WINDOW_CHIPS: ReadonlyArray<{ value: NewLeadWindowFilter; label: string; count: 'total' | 'urgent' | 'expired' }> = [
  { value: '', label: 'ทั้งหมด', count: 'total' },
  { value: 'urgent', label: 'เร่งด่วน', count: 'urgent' },
  { value: 'expired', label: 'หลุดกรอบ', count: 'expired' },
];
/** ชิปการติดตาม (กดซ้ำ = ยกเลิก) · ไม่สนใจ/ติดต่อไม่ได้ ไม่มีตัวเลข (counts ไม่มีค่านี้) */
export const FOLLOW_CHIPS: ReadonlyArray<{ value: Exclude<NewLeadFollowFilter, ''>; label: string; count: 'todo' | 'today' | null }> = [
  { value: 'todo', label: 'ยังไม่ได้ตาม', count: 'todo' },
  { value: 'today', label: 'นัดวันนี้', count: 'today' },
  { value: 'closed', label: 'ไม่สนใจ/ติดต่อไม่ได้', count: null },
];

/** คำสั้นบนป้ายสถานะดีล (สีของป้ายแยกจากชิป RFM — .stage-pill ใน app.css) */
export const STAGE_WORD: Readonly<Record<NewLeadStage, string>> = { hot: 'Hot', warm: 'Warm', cold: 'Cold' };
/** ตัวเลือกตัวกรองสถานะดีล (แถวตัวกรอง / แผ่นตัวกรอง) — หน้าเว็บแสดงเป็น "สถานะดีล: <label>" ไม่ให้ปนกับกลุ่ม RFM */
export const STAGE_OPTIONS: ReadonlyArray<{ value: NewLeadStageFilter; label: string }> = [
  { value: '', label: 'ทั้งหมด' }, { value: 'hot', label: 'Hot' }, { value: 'warm', label: 'Warm' }, { value: 'cold', label: 'Cold' },
  { value: 'none', label: 'ยังไม่มีสถานะ' },
];
const STAGES: ReadonlySet<string> = new Set(['hot', 'warm', 'cold']);
const asStage = (v: string | null | undefined): NewLeadStage | null => {
  const x = v?.trim().toLowerCase() ?? '';
  return STAGES.has(x) ? (x as NewLeadStage) : null;
};
const FOLLOWS: ReadonlySet<string> = new Set(Object.keys(STATUS));
const asFollow = (v: string | null | undefined): LeadStatus => (v && FOLLOWS.has(v) ? (v as LeadStatus) : 'new');

/** ไม่สนใจ / ติดต่อไม่ได้: ท้ายรายการ ไม่อยู่ในชิปนาฬิกา */
export const isClosedFollow = (s: LeadStatus): boolean => s === 'lost' || s === 'unreachable';
/** นัดวันนี้หรือเลยนัด (is_today ของ SQL) · today = 'YYYY-MM-DD' เวลาไทย */
export const isDueToday = (l: Pick<NewLead, 'followStatus' | 'callbackDate'>, today: string): boolean =>
  l.followStatus === 'callback' && !!l.callbackDate && !!today && l.callbackDate <= today;

/** รายละเอียดของ tag สถานะดีล = ข้อความหลัง "_" ตัวแรก ('hot_cfแล้วรอชำระ' → 'cfแล้วรอชำระ') · ไม่มี = '' */
export function stageDetail(tag: string | null | undefined): string {
  const t = tag?.trim() ?? '';
  const i = t.indexOf('_');
  return i < 0 ? '' : t.slice(i + 1).trim();
}

const num = (v: number | string | null | undefined): number => (v == null || v === '' ? 0 : Number(v));

export function mapNewLead(r: NewLeadRowJson): NewLead {
  const chatName = r.name?.trim() ?? '';
  const ms = Date.parse(r.last_customer_at);
  const cms = r.last_contact_at ? Date.parse(r.last_contact_at) : Number.NaN;
  return {
    msId: String(r.ms_id), channel: r.channel, platform: CHANNEL_PLATFORM[r.channel] ?? 'other', page: r.page ?? '', brand: r.brand,
    name: chatName || 'ไม่ระบุชื่อ', chatName, ownerTag: r.owner_tag, ownerId: r.owner_id,
    lastAt: localStamp(r.last_customer_at) ?? r.last_customer_at, lastMs: Number.isNaN(ms) ? 0 : ms,
    lastText: r.last_customer_text ?? '', postId: r.post_id, adTitle: r.ad_title,
    stage: asStage(r.stage), stageTag: r.stage_tag?.trim() || null, win: r.win,
    hoursLeft: r.hours_left == null ? null : Number(r.hours_left), silentDays: Number(r.silent_days) || 0,
    followStatus: asFollow(r.follow_status), callbackDate: r.callback_date ?? null, interest: r.interest?.trim() || null,
    lastContactAt: localStamp(r.last_contact_at) ?? null, lastContactMs: Number.isNaN(cms) ? 0 : cms,
    lastRepName: r.last_rep_name?.trim() || null, queued: !!r.queued,
  };
}

export function mapNewLeadCounts(r: NewLeadCountsJson | null | undefined): NewLeadCounts {
  return {
    total: num(r?.total), urgent: num(r?.urgent), expired: num(r?.expired), hot: num(r?.hot), todo: num(r?.todo), today: num(r?.today),
  };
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
      // silent_days = floor(ชั่วโมง / 24) จึงไม่ใช่ "วันนี้" ตามปฏิทิน (ทักเมื่อเย็นวานก็เป็น 0)
      return { text: l.silentDays > 0 ? `เงียบ ${l.silentDays} วัน` : 'ทักไม่ถึง 1 วัน', tone: 'muted' };
  }
}

/** p_owner ของ RPC: หัวหน้าดูในมุมมองเซลล์ (forUser) ก่อน → ตัวเลือกของหัวหน้า ('all' | 'none' | id เซลล์) → 'me' */
export function ownerParam(o: { isAdmin: boolean; forUser: string | null; pick: string }): string {
  if (o.forUser) return o.forUser;
  if (o.isAdmin && o.pick) return o.pick;
  return 'me';
}

/** ตัวเลือกเซลล์ในตัวกรองเจ้าของของหัวหน้า: เฉพาะสมาชิก active คนอื่น (เซลล์ที่ปิดใช้งาน RPC ตอบ invalid_user) */
export const ownerPickReps = (reps: ReadonlyArray<Rep>, meId: string): Rep[] => reps.filter((r) => r.active !== false && r.id !== meId);

/** มีตัวกรองที่มีผลจริง: ตัวเลือกเจ้าของ (pick) ใช้เฉพาะหัวหน้าที่ไม่ได้ดูในมุมมองเซลล์ (ดู ownerParam) */
export const newLeadsFiltered = (o: {
  win: string; stage: string; follow?: string; q: string; isAdmin: boolean; forUser: string | null; pick: string;
}): boolean => !!o.win || !!o.stage || !!o.follow || !!o.q || (o.isAdmin && !o.forUser && !!o.pick);

/** จำนวนบนปุ่ม "ตัวกรอง" (มือถือ): สถานะดีล + ตัวเลือกเจ้าของของหัวหน้า (ชิปเวลาตอบ/การติดตามอยู่บนหน้า ไม่นับ) */
export const newLeadsSheetCount = (o: { stage: string; isAdmin: boolean; forUser: string | null; pick: string }): number =>
  (o.stage ? 1 : 0) + (o.isAdmin && !o.forUser && o.pick ? 1 : 0);

export const mineTabFromSearch = (search: string): MineTab => (new URLSearchParams(search).get('tab') === 'new' ? 'new' : 'old');
/** query ของแท็บที่เลือก: แก้เฉพาะ tab (ใหม่ = tab=new, เดิม = ลบ tab) query อื่น (ตัวกรองของ BasePage) คงไว้ */
export function mineTabSearch(tab: MineTab, search: string): string {
  const q = new URLSearchParams(search);
  if (tab === 'new') q.set('tab', 'new');
  else q.delete('tab');
  const s = q.toString();
  return s ? `?${s}` : '';
}

const RANK: Readonly<Record<NewLeadWindow, number>> = { open: 0, urgent: 0, none: 1, expired: 2 };
/** sort_rank ของ SQL: ไม่สนใจ/ติดต่อไม่ได้ = 3 ก่อนดูนาฬิกา */
const rankOf = (l: NewLead): number => (isClosedFollow(l.followStatus) ? 3 : RANK[l.win]);
/** ms_id (bigint) เทียบแบบตัวเลขเหมือน SQL: เลขล้วนเทียบความยาวก่อน (ไม่มีศูนย์นำหน้า) */
function compareMsId(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
/**
 * ลำดับเดียวกับ dsales_new_leads_list: เหลือเวลาน้อยก่อน → ช่องทางไม่มีกรอบ (เงียบนานก่อน) → หลุดกรอบ (เพิ่งหลุดก่อน)
 * → ไม่สนใจ/ติดต่อไม่ได้ (ติดต่อล่าสุดก่อน, ไม่เคยติดต่อท้ายสุด)
 */
export function compareNewLeads(a: NewLead, b: NewLead): number {
  const ra = rankOf(a), rb = rankOf(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || compareMsId(a.msId, b.msId);
  if (ra === 1) return a.lastMs - b.lastMs || compareMsId(a.msId, b.msId);
  if (ra === 2) return b.lastMs - a.lastMs || compareMsId(a.msId, b.msId);
  return b.lastContactMs - a.lastContactMs || compareMsId(a.msId, b.msId);
}

/**
 * โหมด fixture: กรอง/เรียง/แบ่งหน้าแบบเดียวกับ RPC (ข้อมูลตัวอย่าง fixtureNewLeads ผ่าน state.newLeadsDemo)
 * ปิดการขายแล้ว (won) ไม่อยู่ในรายการและไม่นับ · today = วันนี้ของ state (ใช้กับ "นัดวันนี้")
 */
export function demoNewLeads(
  rows: ReadonlyArray<NewLeadRowJson>,
  f: { owner: string; meId: string; brand: string | null; window: string; stage?: string; follow?: string; today?: string; q: string; page: number },
): { rows: NewLead[]; total: number; counts: NewLeadCounts } {
  const owner = f.owner === 'me' ? f.meId : f.owner;
  const q = f.q.trim().toLowerCase();
  const st = f.stage?.trim().toLowerCase() ?? '';
  const fl = f.follow?.trim().toLowerCase() ?? '';
  const today = f.today ?? '';
  const scoped = rows.map(mapNewLead).filter((l) => l.followStatus !== 'won'
    && (owner === 'all' || (owner === 'none' ? l.ownerId === null : l.ownerId === owner)) && (!f.brand || l.brand === f.brand));
  const open = scoped.filter((l) => !isClosedFollow(l.followStatus));
  const counts: NewLeadCounts = {
    total: scoped.length, urgent: open.filter((l) => l.win === 'urgent').length, expired: open.filter((l) => l.win === 'expired').length,
    hot: scoped.filter((l) => l.stage === 'hot').length, todo: scoped.filter((l) => l.followStatus === 'new').length,
    today: scoped.filter((l) => isDueToday(l, today)).length,
  };
  const hit = scoped.filter((l) =>
    // stage / follow ไม่สนตัวพิมพ์ · none = ยังไม่มีสถานะ (RPC ตอบ invalid_* กับค่าอื่น — ที่นี่ค่าอื่นไม่ตรงแถวไหน)
    (!f.window || (l.win === f.window && !isClosedFollow(l.followStatus)))
    && (!st || (st === 'none' ? l.stage === null : l.stage === st))
    && (!fl || (fl === 'todo' && l.followStatus === 'new') || (fl === 'today' && isDueToday(l, today)) || (fl === 'closed' && isClosedFollow(l.followStatus)))
    && (!q || l.chatName.toLowerCase().includes(q)),
  ).sort(compareNewLeads);
  return { rows: hit.slice(f.page * PAGE, (f.page + 1) * PAGE), total: hit.length, counts };
}

/** ข้อความแถวว่าง · โหลดไม่สำเร็จ = '' (แสดงแค่แถบ error ไม่บอกว่า "ไม่มีลูกค้า") */
export function emptyNewLeadsText(o: { busy: boolean; filtered: boolean; failed?: boolean }): string {
  if (o.busy) return 'กำลังโหลด…';
  if (o.failed) return '';
  return o.filtered ? 'ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง' : 'ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน';
}
```

- [ ] **Step 4: รัน test ของ `newLeads`**

Run: `npx vitest run lib/domain/newLeads.test.ts`
Expected: PASS ทั้งไฟล์ (รวม test เดิมที่ไม่มีฟิลด์ follow = ทุกห้อง `new`)

- [ ] **Step 5: `{โฆษณา}` ใน `lib/domain/outreach.ts` (test ก่อน)**

ต่อท้าย describe ที่มี `renderTemplate` ใน `lib/domain/outreach.test.ts` (ใน `it` ใหม่ ภายใน describe เดียวกับบรรทัด `expect(renderTemplate('สวัสดี {ชื่อ} จาก {ร้าน} …`):

```ts
  it('{โฆษณา} = ad title (new leads only; empty elsewhere)', () => {
    expect(renderTemplate('สวัสดี {ชื่อ} จาก {โฆษณา}', { name: 'แพรวา', ad: 'VDO3' })).toEqual({ text: 'สวัสดี แพรวา จาก VDO3', missing: [], unknown: [] });
    expect(renderTemplate('{โฆษณา}', { name: 'ก' })).toEqual({ text: '', missing: ['{โฆษณา}'], unknown: [] });
    expect(TEMPLATE_VARS.map((v) => v.key)).toEqual(['{ชื่อ}', '{สินค้าล่าสุด}', '{ร้าน}', '{โฆษณา}']);
    expect(SAMPLE_VALUES.ad).toBe('VDO น้องอคิณ');
  });
```

(เพิ่ม `SAMPLE_VALUES, TEMPLATE_VARS,` ใน import ของ test ถ้ายังไม่มี) · Run: `npx vitest run lib/domain/outreach.test.ts` → FAIL (`{โฆษณา}` เป็น unknown)

แล้วใน `lib/domain/outreach.ts` แทน 3 บรรทัดของ `TEMPLATE_VARS` / `TemplateValues` / `SAMPLE_VALUES` และบรรทัด `const vals` ใน `renderTemplate`:

```ts
export const TEMPLATE_VARS = [
  { key: '{ชื่อ}', label: 'ชื่อลูกค้า', sample: 'คุณสมใจ' },
  { key: '{สินค้าล่าสุด}', label: 'สินค้าในบิลล่าสุดของแบรนด์นั้น', sample: 'เตียงนอนเด็กรุ่นคลาสสิก' },
  { key: '{ร้าน}', label: 'ชื่อเพจของห้องแชตที่ส่ง', sample: 'Bebeplayofficial' },
  { key: '{โฆษณา}', label: 'ชื่อโฆษณาที่ลูกค้ากดมา (ลูกค้าใหม่เท่านั้น)', sample: 'VDO น้องอคิณ' },
] as const;
/** ad = ชื่อโฆษณา (แท็บลูกค้าใหม่) · Direct Sale ไม่มีค่านี้ = ข้อความว่าง (dsales_outreach_plan แทน {โฆษณา} ด้วย '') */
export interface TemplateValues { name?: string | null; product?: string | null; shop?: string | null; ad?: string | null }
export const SAMPLE_VALUES: TemplateValues = {
  name: TEMPLATE_VARS[0].sample, product: TEMPLATE_VARS[1].sample, shop: TEMPLATE_VARS[2].sample, ad: TEMPLATE_VARS[3].sample,
};
```

```ts
  const vals: Record<string, string> = {
    '{ชื่อ}': v.name?.trim() || '', '{สินค้าล่าสุด}': v.product?.trim() || '', '{ร้าน}': v.shop?.trim() || '', '{โฆษณา}': v.ad?.trim() || '',
  };
```

Run: `npx vitest run lib/domain/outreach.test.ts` → PASS (`demoPreview` ของ Direct Sale ไม่ส่ง `ad` → `{โฆษณา}` ว่าง เหมือน SQL)

- [ ] **Step 6: test ของ `newLeadFollow.ts`**

สร้าง `lib/domain/newLeadFollow.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { NewLeadDemoLogJson, NewLeadRowJson, Rep, Template } from '@/lib/api/types';
import {
  buildNlLog, demoNewLeadHistory, demoNewLeadLog, demoNewLeadPreview, demoNewLeadSend, demoNowIso, initialNlLogForm, lastContactText, mapNlLog,
  NL_STATUS_OPTIONS, nlDefaultBrand, nlLogDoneText, nlPageCheck, nlSendDoneText, nlSetPage, nlSkipText, nlToggle, nlWho, splitNlPreview, validateNlLog,
} from './newLeadFollow';
import { mapNewLead } from './newLeads';

const today = '2026-11-04';
const at = (hoursAgo: number) => new Date(Date.parse(`${today}T12:00:00+07:00`) - hoursAgo * 3600_000).toISOString();
const row = (o: Partial<NewLeadRowJson>): NewLeadRowJson => ({
  ms_id: 1, channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', name: 'ลูกค้า', owner_tag: 'Admin_Dev', owner_id: 'r4',
  first_customer_at: at(20), last_customer_at: at(20), last_customer_text: 'สนใจค่ะ', post_id: null, ad_title: null, stage: null, stage_tag: null,
  win: 'open', hours_left: 148, silent_days: 0, total_count: 1, ...o,
});
const reps: Rep[] = [
  { id: 'r1', name: 'อาทิตยา คชสร', initials: 'อค', role: 'sales' },
  { id: 'r4', name: 'Dev MPD', initials: 'DE', role: 'admin' },
];
const tpl = (o: Partial<Template> = {}): Template => ({
  id: 't1', brand: 'bebeplay', name: 'ทักลูกค้าใหม่', body: 'สวัสดี {ชื่อ} {ร้าน} {โฆษณา}', active: true, updated_at: null, ...o,
});

describe('log form (popup บันทึกของลูกค้าใหม่)', () => {
  const l = mapNewLead(row({ follow_status: 'callback', callback_date: '2026-11-05', interest: 'คอก Homie' }));
  it('starts from the room: new / won → following, future callback kept, interest kept, closed date = today', () => {
    expect(initialNlLogForm(l, 'call', today)).toEqual({
      type: 'call', result: 'คุยแล้ว', status: 'callback', callback: '2026-11-05', interest: 'คอก Homie', bills: '', amount: '', closed: today, note: '',
    });
    expect(initialNlLogForm(mapNewLead(row({})), 'chat', today)).toMatchObject({ type: 'chat', result: 'ตอบกลับแล้ว', status: 'following', callback: '' });
    expect(initialNlLogForm(mapNewLead(row({ follow_status: 'callback', callback_date: '2026-11-01' })), 'chat', today).callback).toBe('');
    expect(NL_STATUS_OPTIONS.map(([v]) => v)).toEqual(['following', 'callback', 'won', 'lost', 'unreachable']);
  });
  it('validates like the RPC: callback date, lost note, non-negative amount', () => {
    const f = initialNlLogForm(mapNewLead(row({})), 'chat', today);
    expect(validateNlLog({ ...f, status: 'callback', callback: '' }, today)).toEqual({ msg: 'เลือกวันที่นัดติดต่อก่อนบันทึก', field: 'callback' });
    expect(validateNlLog({ ...f, status: 'callback', callback: '2026-11-03' }, today)).toEqual({ msg: 'วันที่นัดติดต่อต้องไม่ย้อนหลัง', field: 'callback' });
    expect(validateNlLog({ ...f, status: 'lost', note: '  ' }, today)).toEqual({ msg: 'ใส่เหตุผลในหมายเหตุก่อนบันทึก', field: 'note' });
    expect(validateNlLog({ ...f, status: 'won', amount: '-1' }, today)).toEqual({ msg: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ', field: 'amount' });
    expect(validateNlLog({ ...f, status: 'won' }, today)).toBeNull(); // บิล/ยอดไม่บังคับ
    expect(validateNlLog({ ...f, status: 'unreachable' }, today)).toBeNull();
  });
  it('builds the RPC input: won keeps bills / amount / date, other statuses send none', () => {
    const f = initialNlLogForm(mapNewLead(row({})), 'call', today);
    expect(buildNlLog({ ...f, status: 'won', bills: '312345, 312399', amount: '1290', note: ' โอนแล้ว ' }, '990001')).toEqual({
      msId: '990001', type: 'call', result: 'คุยแล้ว', note: 'โอนแล้ว', status: 'won', callback: null, interest: '',
      bills: ['312345', '312399'], amount: 1290, closedAt: today,
    });
    expect(buildNlLog({ ...f, status: 'callback', callback: '2026-11-06', bills: '9', amount: '5' }, '1')).toMatchObject({
      status: 'callback', callback: '2026-11-06', bills: [], amount: null, closedAt: null,
    });
    expect(buildNlLog({ ...f, status: 'won' }, '1')).toMatchObject({ bills: [], amount: null, closedAt: today });
    expect(nlLogDoneText('won')).toBe('ปิดการขายแล้ว ห้องนี้ออกจากรายการลูกค้าใหม่');
    expect(nlLogDoneText('following')).toBe('บันทึกแล้ว');
  });
  it('last contact line', () => {
    expect(lastContactText(mapNewLead(row({ last_contact_at: '2026-11-03T09:00:00Z', last_rep_name: 'Dev MPD' })))).toBe('ติดต่อล่าสุด: Dev MPD · 3/11/2026 16:00');
    expect(lastContactText(mapNewLead(row({})))).toBe('');
  });
});

describe('send preview (โหมด fixture แบบเดียวกับ dsales_new_lead_send_plan)', () => {
  const rows = [
    row({ ms_id: 1, name: 'แพรวา', ad_title: 'VDO3' }),
    row({ ms_id: 2, name: 'Mild', last_customer_at: at(30) }),
    row({ ms_id: 3, name: 'Nok', queued: true }),
    row({ ms_id: 4, name: 'แม่ข้าวปั้น', channel: 'Line', last_customer_at: at(240), win: 'none', hours_left: null }),
    row({ ms_id: 5, name: 'Ton', owner_id: 'r1', brand: 'hosttail', page: 'Host Tail' }),
    row({ ms_id: 6, name: 'Ploy', follow_status: 'won' }),
  ];
  const opt = { template: tpl(), text: '', actor: 'r4', any: false, today };
  it('skip reasons in RPC order, sendable rooms first then by ms_id, messages rendered', () => {
    const p = demoNewLeadPreview(rows, ['1', '2', '3', '4', '5', '6', '9', '1'], opt);
    expect(p.map((r) => [String(r.ms_id), r.skip])).toEqual([
      ['1', null], ['4', null], ['2', 'window_closed'], ['3', 'already_queued'], ['5', 'not_owner'], ['6', 'closed'], ['9', 'not_found'],
    ]);
    expect(p[0].message).toBe('สวัสดี แพรวา Bebeplayofficial VDO3');
    expect(p[1].message).toBe('สวัสดี แม่ข้าวปั้น Bebeplayofficial ');
    expect(p.filter((r) => r.skip).every((r) => r.message === null)).toBe(true);
    expect(splitNlPreview(p)).toMatchObject({ send: [{ ms_id: 1 }, { ms_id: 4 }] });
  });
  it('typed text wins over the template; wrong brand only with a template; admin may send to any room', () => {
    expect(demoNewLeadPreview(rows, ['5'], { ...opt, any: true })[0].skip).toBe('wrong_brand');
    expect(demoNewLeadPreview(rows, ['5'], { ...opt, any: true, template: null, text: 'ทดสอบ {ชื่อ}' })[0]).toMatchObject({ skip: null, message: 'ทดสอบ Ton' });
    expect(demoNewLeadPreview(rows, ['2'], { ...opt, windowHours: 168 })[0].skip).toBeNull();
    expect(nlSkipText('window_closed')).toBe('เลยกรอบส่งของ Meta');
    expect(nlSkipText('weird')).toBe('weird');
  });
  it('send marks the rooms queued and reports the skipped ones', () => {
    const p = demoNewLeadPreview(rows, ['1', '2', '3'], opt);
    const r = demoNewLeadSend(rows, p);
    expect(r.result).toEqual({ batch_id: 'demo-batch', queued: 1, skipped: [{ ms_id: 2, reason: 'window_closed' }, { ms_id: 3, reason: 'already_queued' }] });
    expect(r.rows.find((x) => x.ms_id === 1)?.queued).toBe(true);
    expect(r.rows.find((x) => x.ms_id === 2)?.queued).toBeUndefined();
    expect(nlSendDoneText(r.result)).toBe('เข้าคิวส่งข้อความ 1 ห้อง · ข้าม 2 ห้อง');
    expect(nlSendDoneText({ queued: 3, skipped: [] })).toBe('เข้าคิวส่งข้อความ 3 ห้อง');
    expect(demoNewLeadSend(rows, demoNewLeadPreview(rows, ['3'], opt)).result.batch_id).toBeNull();
  });
  it('default brand = most rooms of the selection (tie → Bebeplay)', () => {
    expect(nlDefaultBrand([{ brand: 'hosttail' }, { brand: 'hosttail' }, { brand: 'bebeplay' }])).toBe('hosttail');
    expect(nlDefaultBrand([{ brand: 'hosttail' }, { brand: 'bebeplay' }])).toBe('bebeplay');
    expect(nlDefaultBrand([])).toBe('bebeplay');
  });
});

describe('selection (ช่องเลือกในแถว)', () => {
  const a = mapNewLead(row({ ms_id: 1 })), b = mapNewLead(row({ ms_id: 2 }));
  it('toggle / page / page state', () => {
    const one = nlToggle(new Map(), a);
    expect([...one.keys()]).toEqual(['1']);
    expect(nlPageCheck(one, [a, b])).toBe('some');
    const all = nlSetPage(one, [a, b], true);
    expect(nlPageCheck(all, [a, b])).toBe('all');
    expect(nlPageCheck(nlSetPage(all, [a, b], false), [a, b])).toBe('none');
    expect(nlToggle(one, a).size).toBe(0);
  });
});

describe('fixture log + history', () => {
  it('who: own room / admin on a rep room / view-as / room without owner', () => {
    const t = '2026-11-04T05:00:00.000Z';
    expect(nlWho({ ownerId: 'r1', meId: 'r4', forUser: null, reps, at: t })).toEqual({ repId: 'r1', repName: 'อาทิตยา คชสร', byId: 'r4', byName: 'Dev MPD', at: t });
    expect(nlWho({ ownerId: 'r4', meId: 'r4', forUser: null, reps, at: t })).toMatchObject({ repId: 'r4', byId: null, byName: null });
    expect(nlWho({ ownerId: 'r1', meId: 'r4', forUser: 'r1', reps, at: t })).toMatchObject({ repId: 'r1', byId: 'r4' });
    expect(nlWho({ ownerId: null, meId: 'r4', forUser: null, reps, at: t })).toMatchObject({ repId: 'r4', byId: null });
    expect(demoNowIso(today, new Date('2026-12-04T03:15:00Z'))).toBe('2026-11-04T03:15:00.000Z');
  });
  it('log updates the row and appends to the history (newest first)', () => {
    const rows = [row({ ms_id: 7, interest: 'คอก' })];
    const old: NewLeadDemoLogJson[] = [{
      id: 'x1', ms_id: '7', type: 'chat', result: 'ตอบกลับแล้ว', note: null, status_after: 'following', due: null, rep_id: 'r4', rep_name: 'Dev MPD',
      logged_by: null, logged_by_name: null, outreach_id: null, created_at: '2026-11-03T03:00:00.000Z',
    }];
    const f = initialNlLogForm(mapNewLead(rows[0]), 'call', today);
    const who = nlWho({ ownerId: 'r4', meId: 'r4', forUser: null, reps, at: '2026-11-04T04:00:00.000Z' });
    const out = demoNewLeadLog(rows, old, buildNlLog({ ...f, status: 'callback', callback: '2026-11-06', interest: '' }, '7'), who);
    expect(out.rows[0]).toMatchObject({
      follow_status: 'callback', callback_date: '2026-11-06', interest: 'คอก', last_contact_at: '2026-11-04T04:00:00.000Z', last_rep_name: 'Dev MPD',
    });
    const h = demoNewLeadHistory(out.logs, '7');
    expect(h.map((x) => x.status_after)).toEqual(['callback', 'following']);
    expect(h[0]).toMatchObject({ type: 'call', result: 'คุยแล้ว', note: null, due: '2026-11-06', rep_id: 'r4', logged_by: null });
    expect(mapNlLog(h[0])).toMatchObject({ statusAfter: 'callback', due: '2026-11-06', repName: 'Dev MPD', byName: null, worker: false, at: '2026-11-04T11:00' });
    expect(demoNewLeadHistory(out.logs, '8')).toEqual([]);
  });
});
```

- [ ] **Step 7: รัน test ให้ล้ม**

Run: `npx vitest run lib/domain/newLeadFollow.test.ts`
Expected: FAIL — `Cannot find module './newLeadFollow'`

- [ ] **Step 8: สร้าง `lib/domain/newLeadFollow.ts`**

```ts
import type { NewLeadLogInput } from '@/lib/api/rpc';
import type {
  ContactType, LeadStatus, NewLeadDemoLogJson, NewLeadLogJson, NewLeadPreviewRow, NewLeadRowJson, NewLeadSendResult, NewLeadSendSkip, Rep, Template,
} from '@/lib/api/types';
import { STATUS, type Brand } from '@/lib/constants';
import { fmtDT, localStamp, nowStamp } from '@/lib/format';
import { LOG_RESULTS, splitBills } from './log';
import type { NewLead } from './newLeads';
import { renderTemplate } from './outreach';

// ติดตามลูกค้าใหม่: ฟอร์มบันทึก, ตัวอย่าง/ผลส่ง, ช่องเลือก, ประวัติ และการเขียนในหน่วยความจำของโหมด fixture
// spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md ข้อ 3, 5, 6 — กติกาเดียวกับ dsales_new_lead_log / _send_plan

/* ---------- ฟอร์มบันทึก ---------- */
export type NlLogStatus = Exclude<LeadStatus, 'new'>;
/** สถานะหลังบันทึก: ชุดเดียวกับ Direct Sale (ไม่มีห้ามโทร/คัดออก — ห้องลูกค้าใหม่ไม่มีเบอร์และไม่ได้จอง) */
export const NL_STATUS_OPTIONS: ReadonlyArray<[NlLogStatus, string]> = (Object.keys(STATUS) as LeadStatus[])
  .filter((k): k is NlLogStatus => k !== 'new')
  .map((k): [NlLogStatus, string] => [k, STATUS[k]]);

export interface NlLogForm {
  type: ContactType; result: string; status: NlLogStatus; callback: string; interest: string; bills: string; amount: string; closed: string; note: string;
}
export type NlLogField = 'callback' | 'note' | 'amount';

/** ค่าเริ่ม: ใหม่ (หรือ won ที่ยังค้างในหน้า) → กำลังติดตาม · วันนัดเดิมที่ยังไม่ผ่าน · สินค้าที่สนใจเดิม · วันที่ปิด = วันนี้ */
export function initialNlLogForm(l: Pick<NewLead, 'followStatus' | 'callbackDate' | 'interest'>, type: ContactType, today: string): NlLogForm {
  return {
    type, result: LOG_RESULTS[type][0],
    status: l.followStatus === 'new' || l.followStatus === 'won' ? 'following' : l.followStatus,
    callback: l.callbackDate && l.callbackDate >= today ? l.callbackDate : '',
    interest: l.interest ?? '', bills: '', amount: '', closed: today, note: '',
  };
}

/** ตรวจก่อนบันทึก (ลำดับเดียวกับ RPC): วันนัด → หมายเหตุของ "ไม่สนใจ" → ยอดติดลบ · บิล/ยอดของปิดการขายไม่บังคับ */
export function validateNlLog(f: NlLogForm, today: string): { msg: string; field: NlLogField } | null {
  if (f.status === 'callback' && !f.callback) return { msg: 'เลือกวันที่นัดติดต่อก่อนบันทึก', field: 'callback' };
  if (f.status === 'callback' && f.callback < today) return { msg: 'วันที่นัดติดต่อต้องไม่ย้อนหลัง', field: 'callback' };
  if (f.status === 'lost' && !f.note.trim()) return { msg: 'ใส่เหตุผลในหมายเหตุก่อนบันทึก', field: 'note' };
  if (f.status === 'won' && f.amount.trim() && !(Number(f.amount) >= 0)) return { msg: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ', field: 'amount' };
  return null;
}

/** ฟอร์ม → อาร์กิวเมนต์ dsales_new_lead_log (ข้อมูลปิดการขายส่งเฉพาะสถานะ won) */
export function buildNlLog(f: NlLogForm, msId: string): NewLeadLogInput {
  const won = f.status === 'won';
  return {
    msId, type: f.type, result: f.result, note: f.note.trim(), status: f.status,
    callback: f.status === 'callback' ? f.callback : null, interest: f.interest.trim(),
    bills: won ? splitBills(f.bills) : [], amount: won && f.amount.trim() ? Number(f.amount) : null, closedAt: won ? f.closed || null : null,
  };
}

export const nlLogDoneText = (status: LeadStatus): string => (status === 'won' ? 'ปิดการขายแล้ว ห้องนี้ออกจากรายการลูกค้าใหม่' : 'บันทึกแล้ว');

/** "ติดต่อล่าสุด: ชื่อเซลล์ · เวลา" ('' = ยังไม่เคยติดต่อ) */
export const lastContactText = (l: Pick<NewLead, 'lastContactAt' | 'lastRepName'>): string =>
  l.lastContactAt ? `ติดต่อล่าสุด: ${l.lastRepName ? `${l.lastRepName} · ` : ''}${fmtDT(l.lastContactAt)}` : '';

/* ---------- ส่งข้อความ ---------- */
export const NL_SKIP_TEXT: Readonly<Record<NewLeadSendSkip, string>> = {
  not_found: 'ไม่อยู่ในรายการลูกค้าใหม่แล้ว',
  not_owner: 'ไม่ใช่ห้องของคุณ',
  closed: 'ปิดการขายแล้ว',
  wrong_brand: 'template คนละแบรนด์กับเพจของห้องนี้',
  already_queued: 'มีข้อความรอส่งอยู่แล้ว',
  no_room: 'ไม่พบห้องแชตใน JST',
  window_closed: 'เลยกรอบส่งของ Meta',
};
export const nlSkipText = (s: string | null | undefined): string =>
  s && Object.prototype.hasOwnProperty.call(NL_SKIP_TEXT, s) ? NL_SKIP_TEXT[s as NewLeadSendSkip] : s || '';
export const splitNlPreview = (rows: ReadonlyArray<NewLeadPreviewRow>): { send: NewLeadPreviewRow[]; skip: NewLeadPreviewRow[] } =>
  ({ send: rows.filter((r) => !r.skip), skip: rows.filter((r) => !!r.skip) });
export function nlSendDoneText(r: Pick<NewLeadSendResult, 'queued' | 'skipped'>): string {
  const n = r.skipped?.length ?? 0;
  return `เข้าคิวส่งข้อความ ${r.queued.toLocaleString('th-TH')} ห้อง${n ? ` · ข้าม ${n.toLocaleString('th-TH')} ห้อง` : ''}`;
}
export const NL_TEMPLATE_HELP = 'ตัวแปร: {ชื่อ} = ชื่อแชต · {ร้าน} = ชื่อเพจ · {โฆษณา} = ชื่อโฆษณาที่ลูกค้ากดมา · {สินค้าล่าสุด} ว่างเสมอสำหรับลูกค้าใหม่';
/** แบรนด์เริ่มต้นของรายการ template = แบรนด์ที่ห้องที่เลือกมีมากที่สุด (เท่ากัน/ไม่มี = Bebeplay) */
export function nlDefaultBrand(leads: ReadonlyArray<Pick<NewLead, 'brand'>>): Brand {
  let bebe = 0, host = 0;
  for (const l of leads) {
    if (l.brand === 'bebeplay') bebe += 1;
    else if (l.brand === 'hosttail') host += 1;
  }
  return host > bebe ? 'hosttail' : 'bebeplay';
}

/* ---------- ประวัติ ---------- */
/** byName = หัวหน้าที่บันทึกแทน (null = เซลล์บันทึกเอง) · worker = แถวที่ worker ส่ง (มี outreach_id) · at = เวลาไทย */
export interface NlLogEntry {
  id: string; type: ContactType; result: string; note: string; statusAfter: LeadStatus; due: string | null;
  repName: string; byName: string | null; worker: boolean; at: string;
}
export const mapNlLog = (r: NewLeadLogJson): NlLogEntry => ({
  id: r.id, type: r.type, result: r.result ?? '', note: r.note ?? '', statusAfter: r.status_after, due: r.due,
  repName: r.rep_name ?? '', byName: r.logged_by ? (r.logged_by_name ?? '') : null, worker: !!r.outreach_id,
  at: localStamp(r.created_at) ?? r.created_at,
});

/* ---------- ช่องเลือก (key = ms_id) ---------- */
export type NlSelection = ReadonlyMap<string, NewLead>;
export function nlToggle(sel: NlSelection, l: NewLead): Map<string, NewLead> {
  const next = new Map(sel);
  if (next.has(l.msId)) next.delete(l.msId);
  else next.set(l.msId, l);
  return next;
}
export function nlSetPage(sel: NlSelection, rows: ReadonlyArray<NewLead>, on: boolean): Map<string, NewLead> {
  const next = new Map(sel);
  for (const r of rows) {
    if (on) next.set(r.msId, r);
    else next.delete(r.msId);
  }
  return next;
}
export function nlPageCheck(sel: NlSelection, rows: ReadonlyArray<Pick<NewLead, 'msId'>>): 'all' | 'some' | 'none' {
  const n = rows.filter((r) => sel.has(r.msId)).length;
  return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
}

/* ---------- โหมด fixture: เขียนในหน่วยความจำ ---------- */
export interface NlWho { repId: string; repName: string; byId: string | null; byName: string | null; at: string }
/** ผู้บันทึกแบบ dsales_new_lead_log: view-as → เซลล์คนนั้น · ไม่ใช่ → เจ้าของห้อง (ไม่มี = ตัวเอง) · byId = ตัวเองเมื่อไม่ใช่ rep */
export function nlWho(o: { ownerId: string | null; meId: string; forUser: string | null; reps: ReadonlyArray<Rep>; at: string }): NlWho {
  const repId = o.forUser ?? o.ownerId ?? o.meId;
  const name = (id: string) => o.reps.find((r) => r.id === id)?.name ?? '';
  const byId = repId !== o.meId ? o.meId : null;
  return { repId, repName: name(repId), byId, byName: byId ? name(byId) : null, at: o.at };
}
/** เวลาตอนนี้บน "วันนี้" ของ fixture (ISO) — บันทึกใหม่ต่อจากบันทึกตัวอย่างที่อิงวันนี้ของ fixture */
export const demoNowIso = (today: string, now: Date = new Date()): string => new Date(`${nowStamp(now, today)}:00+07:00`).toISOString();

export function demoNewLeadLog(
  rows: ReadonlyArray<NewLeadRowJson>, logs: ReadonlyArray<NewLeadDemoLogJson>, x: NewLeadLogInput, who: NlWho,
): { rows: NewLeadRowJson[]; logs: NewLeadDemoLogJson[] } {
  const due = x.status === 'callback' ? x.callback : null;
  const out = rows.map((r) => (String(r.ms_id) !== x.msId ? r : {
    ...r, follow_status: x.status, callback_date: due, interest: x.interest.trim() || r.interest || null,
    last_contact_at: who.at, last_rep_name: who.repName || null,
  }));
  const log: NewLeadDemoLogJson = {
    id: `demo-log-${logs.length + 1}`, ms_id: x.msId, type: x.type, result: x.result.trim() || null, note: x.note.trim() || null,
    status_after: x.status, due, rep_id: who.repId, rep_name: who.repName || null, logged_by: who.byId, logged_by_name: who.byName,
    outreach_id: null, created_at: who.at,
  };
  return { rows: out, logs: [...logs, log] };
}

export function demoNewLeadHistory(logs: ReadonlyArray<NewLeadDemoLogJson>, msId: string): NewLeadLogJson[] {
  return logs.filter((g) => g.ms_id === msId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * ตัวอย่างก่อนส่งแบบ dsales_new_lead_send_plan (ไม่มี no_room: ห้องตัวอย่างมีห้องแชตทุกห้อง)
 * "ตอนนี้" = เที่ยงของวันนี้ของ fixture (เวลาอ้างอิงเดียวกับ fixtureNewLeads) · any = หัวหน้าที่ไม่ได้ดูในมุมมองเซลล์
 */
export function demoNewLeadPreview(
  rows: ReadonlyArray<NewLeadRowJson>, ids: ReadonlyArray<string>,
  o: { template: Template | null; text: string; actor: string; any: boolean; today: string; windowHours?: number },
): NewLeadPreviewRow[] {
  const body = o.text.trim() || o.template?.body || '';
  const now = Date.parse(`${o.today}T12:00:00+07:00`);
  const win = (o.windowHours ?? 24) * 3600_000;
  const out = [...new Set(ids)].map((id): NewLeadPreviewRow => {
    const r = rows.find((x) => String(x.ms_id) === id);
    let skip: NewLeadSendSkip | null = null;
    if (!r) skip = 'not_found';
    else if (!o.any && r.owner_id !== o.actor) skip = 'not_owner';
    else if (r.follow_status === 'won') skip = 'closed';
    else if (o.template && r.brand !== o.template.brand) skip = 'wrong_brand';
    else if (r.queued) skip = 'already_queued';
    else if ((r.channel === 'Facebook' || r.channel === 'Instagram') && Date.parse(r.last_customer_at) < now - win) skip = 'window_closed';
    return {
      ms_id: Number(id), name: r?.name ?? null, brand: r?.brand ?? null, page: r?.page ?? null, provider: r?.channel ?? null, chat_name: r?.name ?? null,
      message: r && !skip ? renderTemplate(body, { name: r.name, shop: r.page, ad: r.ad_title }).text : null, skip,
    };
  });
  return out.sort((a, b) => Number(!!a.skip) - Number(!!b.skip) || Number(a.ms_id) - Number(b.ms_id));
}

/** ส่งในโหมด fixture: ห้องที่ส่งได้ = "รอส่ง" · ข้ามเรียงตาม ms_id แบบ dsales_new_lead_send */
export function demoNewLeadSend(
  rows: ReadonlyArray<NewLeadRowJson>, preview: ReadonlyArray<NewLeadPreviewRow>,
): { rows: NewLeadRowJson[]; result: NewLeadSendResult } {
  const send = new Set(preview.filter((p) => !p.skip).map((p) => String(p.ms_id)));
  const skipped = preview.filter((p) => !!p.skip).sort((a, b) => Number(a.ms_id) - Number(b.ms_id))
    .map((p) => ({ ms_id: Number(p.ms_id), reason: p.skip as NewLeadSendSkip }));
  return {
    rows: rows.map((r) => (send.has(String(r.ms_id)) ? { ...r, queued: true } : r)),
    result: { batch_id: send.size ? 'demo-batch' : null, queued: send.size, skipped },
  };
}
```

- [ ] **Step 9: รัน test ทั้งหมดของ domain**

Run: `npx vitest run lib/domain`
Expected: PASS ทุกไฟล์

- [ ] **Step 10: Commit**

```bash
git add lib/domain/newLeads.ts lib/domain/newLeads.test.ts lib/domain/newLeadFollow.ts lib/domain/newLeadFollow.test.ts lib/domain/outreach.ts lib/domain/outreach.test.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(domain): new-lead follow status, chips, log form and send preview" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---


### Task 8: ข้อมูลตัวอย่าง (fixture) + state ในหน่วยความจำ

**Files:**
- Modify: `lib/fixtures/newLeads.ts` (แทนทั้งไฟล์)
- Modify: `lib/fixtures/load.ts`
- Modify: `lib/state/reducer.ts` + `lib/state/reducer.test.ts`

ข้อมูลตัวอย่างหลังแก้ (Dev MPD = `r4`, "เซลล์อื่น" = `reps.find(r => r.id !== meId)` = r1 อาทิตยา คชสร, วันนี้ = 2026-11-04):

| ms_id | ห้อง | เจ้าของ | สถานะติดตาม | บันทึก |
|---|---|---|---|---|
| 990001 | คุณแพรวา | ฉัน | `callback` วันนี้ · สนใจ "คอก Homie 180" | โทร เมื่อวาน 15:20 |
| 990002 | Mild Ch. | ฉัน | `following` | แชต 3 วันก่อน + worker ส่ง 2 วันก่อน |
| 990003 | Nok Natcha | ฉัน | `new` · **รอส่ง** | — |
| 990004 / 990005 | แม่น้องข้าวปั้น / Ploy P. | ฉัน | `new` | — |
| 990006 | Ton Thanakorn | เซลล์อื่น | `following` | แชต เมื่อวาน |
| 990007 / 990008 | Jenny Kh. / Bew Siri | ไม่มี tag | `new` | — |
| 990009 (ใหม่) | Fon Ch. | เซลล์อื่น | `lost` | แชต เมื่อวาน "ซื้อร้านอื่นไปแล้ว" |

จำนวนของ Dev MPD (ของฉัน): ทั้งหมด 5 · เร่งด่วน 2 · หลุดกรอบ 1 · Hot 1 · ยังไม่ได้ตาม 3 · นัดวันนี้ 1 (e2e เดิมที่นับ 5 ห้อง/ลำดับเดิมไม่เปลี่ยน — Fon เป็นของเซลล์อื่น)

- [ ] **Step 1: test ของ reducer**

ใน `lib/state/reducer.test.ts` เพิ่มใน `describe('reducer'`:

```ts
  it('setNewLeadsDemo replaces the fixture new-lead rows and logs (ready only)', () => {
    const rows = [{ ms_id: 1 } as NewLeadRowJson];
    const logs = [{ id: 'g1', ms_id: '1' } as NewLeadDemoLogJson];
    const next = reducer(ready, { type: 'setNewLeadsDemo', rows, logs });
    expect(next.newLeadsDemo).toBe(rows);
    expect(next.newLeadLogsDemo).toBe(logs);
    const lost = reducer(ready, { type: 'sessionLost', reason: 'expired' });
    expect(reducer(lost, { type: 'setNewLeadsDemo', rows, logs })).toBe(lost);
  });
```

และแก้ import: `import type { Campaign, NewLeadDemoLogJson, NewLeadRowJson } from '@/lib/api/types';`

Run: `npx vitest run lib/state/reducer.test.ts` → FAIL (ไม่มี action `setNewLeadsDemo`)

- [ ] **Step 2: `lib/state/reducer.ts`**

1. import: เพิ่ม `NewLeadDemoLogJson,` ใน `import type { Brand, Campaign, DemoCustomer, Lead, LeadJson, NewLeadRowJson, OutreachDemo, Rep } from '@/lib/api/types';`
2. ใน `LoadedPayload` ต่อจาก `newLeadsDemo?: NewLeadRowJson[] | null;`:

```ts
  /** บันทึกการติดต่อตัวอย่างของแท็บ "ลูกค้าใหม่" (ทุกห้อง) — โหมด fixture เท่านั้น */
  newLeadLogsDemo?: NewLeadDemoLogJson[] | null;
```

3. ใน `type Action` ต่อจาก `| { type: 'invalidatePool' }`:

```ts
  /** โหมด fixture: บันทึก/ส่งข้อความของแท็บลูกค้าใหม่เขียนในหน่วยความจำ (แถว + บันทึก แทนทั้งชุด) */
  | { type: 'setNewLeadsDemo'; rows: NewLeadRowJson[]; logs: NewLeadDemoLogJson[] }
```

4. `DATA_ACTIONS` เพิ่ม `'setNewLeadsDemo'`:

```ts
const DATA_ACTIONS: ReadonlySet<Action['type']> = new Set<Action['type']>([
  'upsertLead', 'patchLead', 'removeLead', 'upsertCampaign', 'upsertRep', 'setUi', 'setPool', 'invalidatePool', 'setNewLeadsDemo',
]);
```

5. ใน `switch` ต่อจาก `case 'invalidatePool':` (หลังบรรทัด return ของมัน):

```ts
    case 'setNewLeadsDemo':
      return { ...state, newLeadsDemo: action.rows, newLeadLogsDemo: action.logs };
```

Run: `npx vitest run lib/state/reducer.test.ts` → PASS

- [ ] **Step 3: แทนทั้งไฟล์ `lib/fixtures/newLeads.ts`**

```ts
import type { LeadStatus, NewLeadDemoLogJson, NewLeadRowJson, NewLeadStage, NewLeadWindow, Rep } from '@/lib/api/types';

// โหมด fixture ของแท็บ "ลูกค้าใหม่": ห้องตัวอย่างคงที่ เวลาอ้างอิง "ตอนเที่ยงของวันนี้" ของ fixture (today = 2026-11-04)
// ครบทุกสถานะ: open / urgent (วันและชั่วโมง) / expired / none (LINE) และเจ้าของ: ตัวเอง, เซลล์อื่น, ไม่มี tag
// สถานะดีล (tag hot_/warm_/cold_ ใน JST): Dev MPD มี hot (ห้องเร่งด่วน) / warm / cold และห้องที่ยังไม่มีสถานะ · ห้องไม่มี tag มี hot 1 ห้อง
// สถานะติดตาม (บันทึกในเว็บ): Dev MPD มีนัดวันนี้ 1 · กำลังติดตาม 1 (มีแถวที่ worker ส่ง) · รอส่ง 1 · ยังไม่ติดต่อ 3 · เซลล์อื่นมีห้องไม่สนใจ 1

/** daysAgo + time = เวลาไทยของบันทึก · dueIn = วันนัด (วันจากวันนี้) · worker = แถวที่ worker ส่ง · ผู้บันทึก = เจ้าของห้อง */
interface SeedLog {
  daysAgo: number; time: string; type: 'call' | 'chat'; result: string; note?: string; status: LeadStatus; dueIn?: number; worker?: boolean;
}
/** บันทึกเรียงเก่า → ใหม่ (ติดต่อล่าสุด = แถวสุดท้าย) · callbackIn = วันนัด (วันจากวันนี้) */
interface SeedFollow { status: LeadStatus; callbackIn?: number; interest?: string; queued?: boolean; logs?: SeedLog[] }
interface Seed {
  name: string; channel: string; page: string; brand: string | null; owner: 'me' | 'other' | null; hoursAgo: number; text: string; ad: string | null;
  stage?: string; follow?: SeedFollow;
}
const SEEDS: ReadonlyArray<Seed> = [
  {
    name: 'คุณแพรวา', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 20, text: 'สนใจคอก Homie ไซซ์ 180 ค่ะ', ad: 'VDO3',
    stage: 'warm_ลูกค้ารอตัดสินใจ',
    follow: {
      status: 'callback', callbackIn: 0, interest: 'คอก Homie 180',
      logs: [{ daysAgo: 1, time: '15:20', type: 'call', result: 'คุยแล้ว', note: 'ขอปรึกษาแฟนก่อน นัดโทรกลับวันนี้', status: 'callback', dueIn: 0 }],
    },
  },
  {
    name: 'Mild Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 150, text: 'ผ่อนบัตรได้ไหมคะ', ad: 'VDO น้องอคิณ แม่มุ่ย',
    stage: 'hot_cfแล้วรอชำระ',
    follow: {
      status: 'following', interest: 'คอก Hug Bear Set',
      logs: [
        { daysAgo: 3, time: '10:05', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ส่งตารางผ่อน 0% 10 เดือนให้แล้ว', status: 'following' },
        { daysAgo: 2, time: '14:30', type: 'chat', result: 'ส่งข้อความแล้ว', note: 'สวัสดีค่ะ คุณ Mild Ch. 😊 โปรผ่อน 0% ยังอยู่ถึงสิ้นเดือนนะคะ', status: 'following', worker: true },
      ],
    },
  },
  {
    name: 'Nok Natcha', channel: 'Instagram', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 130, text: 'ขอราคาเก้าอี้หัดนั่ง', ad: null,
    follow: { status: 'new', queued: true },
  },
  { name: 'แม่น้องข้าวปั้น', channel: 'Line', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 240, text: 'เดี๋ยวขอปรึกษาสามีก่อนนะคะ', ad: null },
  { name: 'Ploy P.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 200, text: 'ขอดูรูปสีเทาค่ะ', ad: 'VDO-ปอม', stage: 'cold_ลูกค้าสนใจสินค้า' },
  {
    name: 'Ton Thanakorn', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: 'other', hoursAgo: 40, text: 'คอกแมวมีไซซ์ใหญ่ไหม', ad: 'แมวคุณปัง',
    follow: { status: 'following', logs: [{ daysAgo: 1, time: '11:00', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ส่งรูปคอกแมวไซซ์ XL ให้แล้ว', status: 'following' }] },
  },
  { name: 'Jenny Kh.', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: null, hoursAgo: 160, text: 'ส่งต่างจังหวัดไหมคะ', ad: 'VDO-บิชอง' },
  { name: 'Bew Siri', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: null, hoursAgo: 10, text: 'มีหน้าร้านไหมคะ', ad: 'C30101_คอก Hug Bear Set', stage: 'hot_รอสินค้าเข้า' },
  {
    name: 'Fon Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'other', hoursAgo: 60, text: 'ราคานี้รวมส่งไหมคะ', ad: 'VDO3',
    follow: { status: 'lost', logs: [{ daysAgo: 1, time: '16:45', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ซื้อร้านอื่นไปแล้ว', status: 'lost' }] },
  },
];

const WINDOW_H = 7 * 24, URGENT_H = 2 * 24;
const FB = new Set(['Facebook', 'Instagram']);

/** วันที่ (YYYY-MM-DD) ห่างจาก today n วัน */
function dayOf(today: string, n: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const logAt = (today: string, l: SeedLog): string => new Date(`${dayOf(today, -l.daysAgo)}T${l.time}:00+07:00`).toISOString();
const ownerOf = (s: Seed, meId: string, other: string | null): string | null => (s.owner === 'me' ? meId : s.owner === 'other' ? other : null);
const otherOf = (reps: ReadonlyArray<Rep>, meId: string): string | null => reps.find((r) => r.id !== meId)?.id ?? null;
const nameOf = (reps: ReadonlyArray<Rep>, id: string | null): string | null => (id ? reps.find((r) => r.id === id)?.name ?? null : null);

export function fixtureNewLeads(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadRowJson[] {
  const noon = new Date(`${today}T12:00:00+07:00`).getTime();
  const other = otherOf(reps, meId);
  return SEEDS.map((s, i) => {
    const at = new Date(noon - s.hoursAgo * 3600_000).toISOString();
    const left = FB.has(s.channel) ? WINDOW_H - s.hoursAgo : null;
    const win: NewLeadWindow = left === null ? 'none' : left <= 0 ? 'expired' : left <= URGENT_H ? 'urgent' : 'open';
    const ownerId = ownerOf(s, meId, other);
    const f = s.follow;
    const last = f?.logs?.length ? f.logs[f.logs.length - 1] : null;
    return {
      ms_id: 990001 + i, channel: s.channel, page: s.page, brand: s.brand, name: s.name,
      owner_tag: ownerId ? `Admin_${reps.find((r) => r.id === ownerId)?.name.split(' ')[0] ?? 'Demo'}` : null, owner_id: ownerId,
      first_customer_at: at, last_customer_at: at, last_customer_text: s.text, post_id: s.ad ? String(1120000000000000 + i) : null, ad_title: s.ad,
      stage: (s.stage?.split('_')[0] as NewLeadStage | undefined) ?? null, stage_tag: s.stage ?? null,
      win, hours_left: left, silent_days: Math.floor(s.hoursAgo / 24),
      ...(f ? {
        follow_status: f.status, callback_date: f.callbackIn == null ? null : dayOf(today, f.callbackIn), interest: f.interest ?? null,
        last_contact_at: last ? logAt(today, last) : null, last_rep_name: last ? nameOf(reps, ownerId ?? meId) : null, queued: !!f.queued,
      } : {}),
      total_count: SEEDS.length,
    };
  });
}

/** บันทึกตัวอย่างของทุกห้อง (state.newLeadLogsDemo) — ผู้บันทึก = เจ้าของห้อง, แถว worker มี outreach_id */
export function fixtureNewLeadLogs(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadDemoLogJson[] {
  const other = otherOf(reps, meId);
  return SEEDS.flatMap((s, i) => (s.follow?.logs ?? []).map((l, j): NewLeadDemoLogJson => {
    const repId = ownerOf(s, meId, other) ?? meId;
    return {
      id: `fx-nl-${i + 1}-${j + 1}`, ms_id: String(990001 + i), type: l.type, result: l.result, note: l.note ?? null, status_after: l.status,
      due: l.dueIn == null ? null : dayOf(today, l.dueIn), rep_id: repId, rep_name: nameOf(reps, repId), logged_by: null, logged_by_name: null,
      outreach_id: l.worker ? `fx-q-${i + 1}-${j + 1}` : null, created_at: logAt(today, l),
    };
  }));
}
```

- [ ] **Step 4: `lib/fixtures/load.ts`**

แก้ import เป็น `import { fixtureNewLeadLogs, fixtureNewLeads } from './newLeads';` และต่อจาก `newLeadsDemo: fixtureNewLeads(d.today, d.reps, me.id),`:

```ts
    newLeadLogsDemo: fixtureNewLeadLogs(d.today, d.reps, me.id),
```

- [ ] **Step 5: ตรวจ**

Run: `npm run typecheck` → ไม่มี error · Run: `npm test` → PASS ทั้งหมด (รวม `lib/fixtures/guard.test.ts`)

- [ ] **Step 6: Commit**

```bash
git add lib/fixtures/newLeads.ts lib/fixtures/load.ts lib/state/reducer.ts lib/state/reducer.test.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(fixtures): new-lead follow status, sample logs and in-memory writes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: popup บันทึก / ประวัติ / ส่งข้อความ

**Files:**
- Create: `components/newLeads/NewLeadLogModal.tsx`
- Create: `components/newLeads/NewLeadHistoryModal.tsx`
- Create: `components/newLeads/NewLeadSendModal.tsx`

- [ ] **Step 1: `components/newLeads/NewLeadLogModal.tsx`**

```tsx
'use client';

import { useRef, useState, type FormEvent } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { logNewLead } from '@/lib/api/rpc';
import type { ContactType } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import { LOG_RESULTS } from '@/lib/domain/log';
import {
  buildNlLog, demoNewLeadLog, demoNowIso, initialNlLogForm, NL_STATUS_OPTIONS, nlLogDoneText, nlWho, validateNlLog,
  type NlLogField, type NlLogForm, type NlLogStatus,
} from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/**
 * popup บันทึกการติดต่อของห้องลูกค้าใหม่ (ต้นแบบ LogModal ของ Direct Sale — ไม่มีห้ามโทร/คัดออก และเลขบิลไม่บังคับ)
 * → dsales_new_lead_log (ไม่เขียน dsales_interactions / ไม่นับค่าคอม) · หัวหน้าในมุมมองเซลล์ = บันทึกในนามเซลล์คนนั้น (p_for)
 * โหมด fixture: เขียนลง state (setNewLeadsDemo) แล้ว toast ต่อท้ายว่าไม่ได้บันทึกลง Supabase
 * onDone = ให้แผงโหลดรายการ/จำนวนใหม่หลังบันทึกจริง
 */
export function NewLeadLogModal({ lead: l, type, onDone }: { lead: NewLead; type: ContactType; onDone: () => void }) {
  const { today, live, meId, reps, newLeadsDemo, newLeadLogsDemo } = useAppState();
  const { closeModal, toast, toastError, once, dispatch } = useActions();
  const { forUser } = useActor();
  const seq = useModalSeq();
  const [f, setF] = useState<NlLogForm>(() => initialNlLogForm(l, type, today));
  const cbRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<NlLogForm>) => setF((x) => ({ ...x, ...patch }));
  const focusField = (field: NlLogField) => ({ callback: cbRef, note: noteRef, amount: amountRef })[field].current?.focus();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = validateNlLog(f, today);
    if (bad) {
      toast(bad.msg);
      focusField(bad.field);
      return;
    }
    const input = buildNlLog(f, l.msId);
    const done = nlLogDoneText(input.status);
    if (!live) {
      const who = nlWho({ ownerId: l.ownerId, meId, forUser, reps, at: demoNowIso(today) });
      const next = demoNewLeadLog(newLeadsDemo ?? [], newLeadLogsDemo ?? [], input, who);
      dispatch({ type: 'setNewLeadsDemo', rows: next.rows, logs: next.logs });
      closeModal(seq);
      toast(`${done} (${FIXTURE_NO_WRITE})`);
      return;
    }
    await once(`nl-log-${l.msId}`, async () => {
      try {
        await logNewLead(input, forUser);
        closeModal(seq);
        toast(done);
        onDone();
      } catch (err) {
        toastError(err);
      }
    });
  }

  return (
    <>
      <div className="modal-h"><h3>บันทึก · {l.name}</h3><CloseButton /></div>
      <form id="nl-log-form" noValidate onSubmit={onSubmit}>
        <div className="modal-b">
          <div className="field">
            <label>ช่องทาง</label>
            <div className="seg" id="nl-seg">
              {(['call', 'chat'] as const).map((t) => (
                <button key={t} type="button" data-t={t} className={f.type === t ? 'active' : ''} onClick={() => set({ type: t, result: LOG_RESULTS[t][0] })}>
                  {t === 'call' ? 'โทร' : 'แชต'}
                </button>
              ))}
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="nl-f-res">ผลการติดต่อ</label>
              <select className="select" id="nl-f-res" value={f.result} onChange={(e) => set({ result: e.target.value })}>
                {LOG_RESULTS[f.type].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="nl-f-status">สถานะหลังบันทึก</label>
              <select className="select" id="nl-f-status" value={f.status} onChange={(e) => set({ status: e.target.value as NlLogStatus })}>
                {NL_STATUS_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </div>
            <div className="field wide" id="nl-cb-wrap" hidden={f.status !== 'callback'}>
              <label htmlFor="nl-f-cb">วันที่นัดติดต่อ <span className="req">*</span></label>
              <input className="input" type="date" id="nl-f-cb" ref={cbRef} min={today} value={f.callback} onChange={(e) => set({ callback: e.target.value })} />
            </div>
            <div className="field wide">
              <label htmlFor="nl-f-interest">สินค้าที่ลูกค้าสนใจ</label>
              <input className="input" id="nl-f-interest" value={f.interest} placeholder="เช่น คอก Homie 180, เก้าอี้หัดนั่ง" onChange={(e) => set({ interest: e.target.value })} />
            </div>
            <div className="field wide" id="nl-won-wrap" hidden={f.status !== 'won'}>
              <label htmlFor="nl-f-bills">เลขบิลที่ขายได้ (ไม่บังคับ คั่นหลายบิลด้วยจุลภาค)</label>
              <input className="input" id="nl-f-bills" value={f.bills} placeholder="เช่น 312345, 312399" onChange={(e) => set({ bills: e.target.value })} />
              <label htmlFor="nl-f-amount" style={{ marginTop: 8 }}>ยอดที่ปิดได้ (บาท)</label>
              <input className="input" id="nl-f-amount" ref={amountRef} type="number" min="0" step="1" value={f.amount} onChange={(e) => set({ amount: e.target.value })} />
              <label htmlFor="nl-f-closed" style={{ marginTop: 8 }}>วันที่ปิดการขาย</label>
              <input className="input" id="nl-f-closed" type="date" value={f.closed} onChange={(e) => set({ closed: e.target.value })} />
            </div>
            <div className="field wide">
              <label htmlFor="nl-f-note">หมายเหตุ <span className="req" hidden={f.status !== 'lost'}>* ใส่เหตุผล</span></label>
              <textarea className="textarea" id="nl-f-note" ref={noteRef} placeholder="สรุปสิ่งที่คุยกับลูกค้า" value={f.note} onChange={(e) => set({ note: e.target.value })} />
            </div>
          </div>
          <p className="help" id="nl-log-help">ยอดนี้ไม่นับเป็นค่าคอม Direct Sale · บันทึกของลูกค้าใหม่แยกจากหน้า Direct Sale</p>
        </div>
        <div className="modal-f">
          <button type="button" className="btn" data-close>ยกเลิก</button>
          <button className="btn primary" id="nl-log-save">บันทึก</button>
        </div>
      </form>
    </>
  );
}
```

- [ ] **Step 2: `components/newLeads/NewLeadHistoryModal.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { errorMessage } from '@/lib/api/errors';
import { getNewLeadHistory } from '@/lib/api/rpc';
import type { NewLeadLogJson } from '@/lib/api/types';
import { PATHS } from '@/lib/constants';
import { demoNewLeadHistory, mapNlLog } from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { fmtDate, fmtDT } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * popup ประวัติของห้องลูกค้าใหม่ (dsales_new_lead_history ใหม่สุดก่อน) รวมแถวที่ worker ส่ง ("ส่งข้อความแล้ว" + ข้อความ)
 * หัวบอกสถานะติดตาม/วันนัด/สินค้าที่สนใจปัจจุบัน · ปุ่ม "บันทึกการติดต่อ" เปิด popup บันทึกของห้องนี้ (onLog)
 * โหมด fixture: อ่านจาก state.newLeadLogsDemo
 */
export function NewLeadHistoryModal({ lead: l, onLog }: { lead: NewLead; onLog: () => void }) {
  const { live, newLeadLogsDemo } = useAppState();
  const { handleAuthError } = useActions();
  const [got, setGot] = useState<{ rows: NewLeadLogJson[]; err: string } | null>(null);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getNewLeadHistory(l.msId).then(
      (rows) => {
        if (alive) setGot({ rows: rows ?? [], err: '' });
      },
      (e: unknown) => {
        if (alive && !handleAuthError(e)) setGot({ rows: [], err: 'โหลดประวัติไม่สำเร็จ: ' + errorMessage(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, l.msId, handleAuthError]);

  const rows = live ? (got?.rows ?? null) : demoNewLeadHistory(newLeadLogsDemo ?? [], l.msId);
  const list = rows ? rows.map(mapNlLog) : null;

  return (
    <>
      <div className="modal-h"><h3>ประวัติ · {l.name}</h3><CloseButton /></div>
      <div className="modal-b" id="nl-history">
        <div className="nl-follow-line">
          <StatusBadge status={l.followStatus} />
          {l.followStatus === 'callback' && l.callbackDate ? <span className="tag s-callback">นัดติดต่อ {fmtDate(l.callbackDate)}</span> : null}
          {l.interest ? <span className="sub">สนใจ: {l.interest}</span> : null}
        </div>
        {got?.err ? <div className="login-err">{got.err}</div> : null}
        {list === null ? (
          <div className="empty">กำลังโหลด…</div>
        ) : list.length ? (
          <ul className="timeline">
            {list.map((h) => (
              <li key={h.id} data-log={h.id}>
                <span className={`feed-ic ${h.type}`}><svg viewBox="0 0 24 24"><path d={h.type === 'call' ? PATHS.phone : PATHS.chat} /></svg></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="tl-head">
                    <b>{h.type === 'call' ? 'โทร' : 'แชต'}</b>
                    <span className="sub">{fmtDT(h.at)}{h.repName ? ` · ${h.repName}` : ''}{h.byName ? ` (บันทึกโดย ${h.byName})` : ''}</span>
                    {h.result ? <span className="tag">{h.result}</span> : null}
                    {h.worker ? <span className="tag nl-worker-tag">ส่งผ่าน worker</span> : null}
                    <StatusBadge status={h.statusAfter} />
                    {h.due ? <span className="tag s-callback">นัดติดต่อ {fmtDate(h.due)}</span> : null}
                  </div>
                  {h.note ? <div className="tl-note">{h.note}</div> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">ยังไม่มีบันทึกของห้องนี้</div>
        )}
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ปิด</button>
        <button className="btn primary" id="nl-history-log" onClick={onLog}>บันทึกการติดต่อ</button>
      </div>
    </>
  );
}
```

- [ ] **Step 3: `components/newLeads/NewLeadSendModal.tsx`**

```tsx
'use client';

import { useEffect, useMemo, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { errorMessage } from '@/lib/api/errors';
import { getTemplates, getWorkerStatus, previewNewLeadSend, sendNewLeads } from '@/lib/api/rpc';
import type { NewLeadPreviewRow, Template, WorkerStatus } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE, type Brand } from '@/lib/constants';
import {
  demoNewLeadPreview, demoNewLeadSend, NL_TEMPLATE_HELP, nlDefaultBrand, nlSendDoneText, nlSkipText, splitNlPreview,
} from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { activeTemplates, channelLabel, workerBanners } from '@/lib/domain/outreach';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/** พิมพ์แล้วรอเท่านี้ก่อนสร้างตัวอย่างใหม่ (ไม่ยิง RPC ทุกตัวอักษร) */
const PREVIEW_DEBOUNCE_MS = 400;
/** แสดงข้อความเต็มของ 5 ห้องแรก ที่เหลือพับไว้ */
const EXPANDED = 5;

/**
 * popup ส่งข้อความของลูกค้าใหม่ (1 ห้องจากปุ่มในแถว / หลายห้องจากแถบการเลือก) — spec ข้อ 5, 6
 * - กล่องข้อความคือสิ่งที่ส่ง · เลือก template (ตามแบรนด์) = เติมลงกล่องให้แก้ต่อ และส่ง template id ไปตรวจแบรนด์ (wrong_brand)
 * - ตัวอย่างรายห้องหลังแทนค่าตัวแปร ({ชื่อ} {ร้าน} {โฆษณา}) + ห้องที่ข้ามพร้อมเหตุผล (เลยกรอบส่งของ Meta ฯลฯ) — ไม่เขียนอะไร
 * - ส่ง = dsales_new_lead_send (คิว kind new_lead ไม่มีเบอร์ · ไม่เข้า Direct Sale) → toast + onSent (ล้างที่เลือก, โหลดใหม่)
 * - หัวหน้าในมุมมองเซลล์ = ส่งในนามเซลล์คนนั้น (เฉพาะห้องของเซลล์คนนั้น) · แถบเตือน worker แบบ popup ส่งข้อความเดิม
 * - ที่ว่างของปุ่ม "ให้ AI ร่าง" (spec ข้อ 7 อนาคต) = แถว .nl-send-tools ข้างช่องเลือก template
 * โหมด fixture: template ตัวอย่าง + ตัวอย่างจาก state.newLeadsDemo · ส่ง = ห้องเป็น "รอส่ง" ในหน่วยความจำ
 */
export function NewLeadSendModal({ leads, onSent }: { leads: NewLead[]; onSent: () => void }) {
  const { live, outreachDemo, today, isAdmin, newLeadsDemo, newLeadLogsDemo } = useAppState();
  const { toast, toastError, handleAuthError, once, closeModal, dispatch } = useActions();
  const seq = useModalSeq();
  const { forUser, actorId, viewName } = useActor();
  const ids = useMemo(() => leads.map((l) => l.msId), [leads]);
  const [brand, setBrand] = useState<Brand>(() => nlDefaultBrand(leads));
  const [liveTemplates, setLiveTemplates] = useState<{ brand: Brand; list: Template[] } | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [text, setText] = useState('');
  const [textKey, setTextKey] = useState('');
  const [livePreview, setLivePreview] = useState<{ key: string; rows: NewLeadPreviewRow[] } | null>(null);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [liveWorker, setLiveWorker] = useState<WorkerStatus | null>(null);
  const workerWarns = workerBanners(live ? liveWorker : outreachDemo?.worker).filter((b) => b.kind === 'warn').map((b) => b.text);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getWorkerStatus().then(
      (w) => {
        if (alive) setLiveWorker(w);
      },
      (e: unknown) => {
        handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getTemplates(brand).then(
      (list) => {
        if (alive) setLiveTemplates({ brand, list: list || [] });
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('โหลด template ไม่สำเร็จ: ' + errorMessage(e));
        setLiveTemplates({ brand, list: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, brand, handleAuthError]);

  const templates = useMemo(() => {
    if (!live) return activeTemplates(outreachDemo?.templates ?? [], brand);
    return liveTemplates?.brand === brand ? activeTemplates(liveTemplates.list, brand) : null;
  }, [live, outreachDemo, liveTemplates, brand]);
  const template = templates?.find((t) => t.id === templateId) ?? null;
  const tplId = template?.id ?? null;

  // พิมพ์เสร็จ 400 ms แล้วค่อยสร้างตัวอย่าง (เลือก template = ตั้งทันที)
  useEffect(() => {
    if (text === textKey) return;
    const t = setTimeout(() => setTextKey(text), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, textKey]);

  const previewKey = textKey.trim() ? `${tplId ?? ''}|${textKey}|${ids.join(',')}` : '';
  useEffect(() => {
    if (!live || !previewKey) return;
    let alive = true;
    setErr('');
    previewNewLeadSend(ids, tplId, textKey, forUser).then(
      (r) => {
        if (alive) setLivePreview({ key: previewKey, rows: r || [] });
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('สร้างตัวอย่างข้อความไม่สำเร็จ: ' + errorMessage(e));
        setLivePreview({ key: previewKey, rows: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, previewKey, ids, tplId, textKey, forUser, handleAuthError]);

  const preview = useMemo<NewLeadPreviewRow[] | null>(() => {
    if (!previewKey) return null;
    if (!live) return demoNewLeadPreview(newLeadsDemo ?? [], ids, { template, text: textKey, actor: actorId, any: isAdmin && !forUser, today });
    return livePreview?.key === previewKey ? livePreview.rows : null;
  }, [live, previewKey, newLeadsDemo, ids, template, textKey, actorId, isAdmin, forUser, today, livePreview]);
  const { send, skip } = splitNlPreview(preview ?? []);
  const stale = text !== textKey;
  const nameOf = (ms: number | string) => leads.find((l) => l.msId === String(ms))?.name ?? String(ms);

  const pickTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates?.find((x) => x.id === id);
    if (t) {
      setText(t.body);
      setTextKey(t.body);
    }
  };

  async function onSend() {
    if (!previewKey || stale || !send.length) return;
    if (!live) {
      const r = demoNewLeadSend(newLeadsDemo ?? [], preview ?? []);
      dispatch({ type: 'setNewLeadsDemo', rows: r.rows, logs: newLeadLogsDemo ?? [] });
      closeModal(seq);
      toast(`${nlSendDoneText(r.result)} (${FIXTURE_NO_WRITE})`);
      onSent();
      return;
    }
    await once('nl-send', async () => {
      setSending(true);
      try {
        const res = await sendNewLeads(ids, tplId, textKey, forUser);
        closeModal(seq);
        toast(nlSendDoneText(res));
        onSent();
      } catch (e) {
        toastError(e);
      } finally {
        setSending(false);
      }
    });
  }

  return (
    <>
      <div className="modal-h">
        <h3>ส่งข้อความ{leads.length === 1 ? ` · ${leads[0].name}` : ''}</h3>
        {leads.length > 1 ? <span className="tag">เลือก {leads.length.toLocaleString('th-TH')} ห้อง</span> : null}
        <CloseButton />
      </div>
      <div className="modal-b">
        <div className="form-grid nl-send-tools">
          <div className="field">
            <label htmlFor="nl-send-brand">แบรนด์ของ template</label>
            <select className="select" id="nl-send-brand" value={brand} disabled={sending} onChange={(e) => { setBrand(e.target.value as Brand); setTemplateId(''); }}>
              {(Object.keys(BRAND) as Brand[]).map((b) => <option key={b} value={b}>{BRAND[b]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="nl-send-template">Template</label>
            <select className="select" id="nl-send-template" value={template?.id ?? ''} disabled={sending || templates === null} onChange={(e) => pickTemplate(e.target.value)}>
              <option value="">{templates === null ? 'กำลังโหลด…' : 'พิมพ์ข้อความเอง'}</option>
              {templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          {/* spec ข้อ 7: ปุ่ม "ให้ AI ร่าง" จะวางในแถวนี้ (เติมลงกล่องข้อความด้านล่าง) — ยังไม่ทำในงานนี้ */}
        </div>
        <div className="field">
          <label htmlFor="nl-send-text">ข้อความ</label>
          <textarea className="textarea" id="nl-send-text" rows={5} value={text} disabled={sending} placeholder="พิมพ์ข้อความ หรือเลือก template ด้านบนแล้วแก้ต่อ"
            onChange={(e) => setText(e.target.value)} />
          <p className="help">{NL_TEMPLATE_HELP}</p>
        </div>
        {viewName ? <div className="demo-note" id="nl-send-as">ส่งในนาม <b>{viewName}</b> · เฉพาะห้องของเซลล์คนนี้</div> : null}
        {workerWarns.map((t) => <div key={t} className="warn" data-banner="warn">{t}</div>)}
        {err ? <div className="login-err">{err}</div> : null}
        {!previewKey ? (
          <div className="empty" style={{ padding: 24 }}>พิมพ์ข้อความหรือเลือก template เพื่อดูตัวอย่าง</div>
        ) : preview === null || stale ? (
          <div className="empty" style={{ padding: 24 }}>กำลังสร้างตัวอย่างข้อความ…</div>
        ) : (
          <>
            <div className="sub" id="nl-send-summary">จะส่ง <b>{send.length.toLocaleString('th-TH')}</b> ห้อง · ข้าม <b>{skip.length.toLocaleString('th-TH')}</b> ห้อง</div>
            {send.length ? (
              <div id="nl-send-list">
                {send.map((r, i) => (
                  <details key={String(r.ms_id)} className="list-row" open={i < EXPANDED} data-preview={String(r.ms_id)} style={{ display: 'block' }}>
                    <summary style={{ cursor: 'pointer' }}>
                      <b>{r.name || nameOf(r.ms_id)}</b> <span className="tag">{channelLabel(r.provider, r.page)}</span>
                    </summary>
                    <div className="tl-note" style={{ whiteSpace: 'pre-wrap' }}>{r.message}</div>
                  </details>
                ))}
              </div>
            ) : null}
            {skip.length ? (
              <div id="nl-skip-list">
                <div className="sub"><b>ข้าม (ไม่ส่ง)</b></div>
                {skip.map((r) => (
                  <div key={String(r.ms_id)} className="list-row" data-skip={String(r.ms_id)} style={{ flexWrap: 'wrap', rowGap: 4 }}>
                    <div style={{ minWidth: 150 }}><b>{r.name || nameOf(r.ms_id)}</b></div>
                    <span className="badge s-lost plain">{nlSkipText(r.skip)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
        <p className="help">ส่งทีละข้อความผ่าน JST ในนามแอดมินของร้าน · ไม่เข้า Direct Sale และไม่นับค่าคอม · Facebook/Instagram ส่งได้เฉพาะห้องที่ลูกค้าทักมาไม่เกิน 24 ชม.</p>
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ยกเลิก</button>
        <button className="btn primary" id="nl-send-go" disabled={sending || stale || !send.length} onClick={() => void onSend()}>
          {sending ? 'กำลังส่ง…' : `ส่ง ${send.length.toLocaleString('th-TH')} ห้อง`}
        </button>
      </div>
    </>
  );
}
```

หมายเหตุ: ข้อความ "ไม่เกิน 24 ชม." ตรงกับ setting เริ่มต้น — เมื่อผู้ใช้ปรับ `new_lead_send_window_hours` เป็น 168 ภายหลัง ให้แก้ข้อความนี้ด้วย (ไม่มี RPC อ่าน setting นี้ให้หน้าเว็บในงานนี้)

- [ ] **Step 4: ตรวจ compile + lint**

Run: `npm run typecheck` → ไม่มี error (ยังไม่มีใครใช้ 3 ไฟล์ จนถึง Task 10) · Run: `npm run lint` → ไม่มี error/warning ใหม่ (โดยเฉพาะ `react-hooks/exhaustive-deps`)
`channelLabel` / `activeTemplates` / `workerBanners` เป็น export เดิมของ `lib/domain/outreach.ts` (ใช้ใน `SendOutreachModal`) — ถ้า typecheck บอกว่าไม่มี ให้หยุดตรวจชื่อจริงใน `lib/domain/outreach.ts` แล้วแก้ import ให้ตรง

- [ ] **Step 5: Commit**

```bash
git add components/newLeads/NewLeadLogModal.tsx components/newLeads/NewLeadHistoryModal.tsx components/newLeads/NewLeadSendModal.tsx
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): new-lead log, history and send popups" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: แผง "ลูกค้าใหม่" — คอลัมน์การติดตาม, ปุ่ม, ช่องเลือก, ชิปใหม่, มือถือ

**Files:**
- Modify: `components/newLeads/NewLeadsPanel.tsx` (แทนทั้งไฟล์)
- Modify: `components/newLeads/MineTabs.tsx`
- Modify: `components/newLeads/useNewLeadCounts.ts`
- Modify: `styles/app.css`

- [ ] **Step 1: `components/newLeads/useNewLeadCounts.ts`**

1. เปลี่ยน signature และคอมเมนต์บรรทัดแรกของ doc:

```ts
/**
 * จำนวนลูกค้าใหม่ ทั้งหมด / เร่งด่วน / หลุดกรอบ / Hot / ยังไม่ได้ตาม / นัดวันนี้ (dsales_new_leads_counts) ของ owner + แบรนด์
 * - owner null = ไม่โหลด (คืน null) · โหลดใหม่เมื่อ owner/แบรนด์เปลี่ยน หรือ version เพิ่ม (หลังบันทึก/ส่งข้อความ)
 * - ผลผูกกับ key ของ owner/แบรนด์ที่ขอ: ระหว่างรอผลของ owner/แบรนด์ใหม่ (หรือโหลดไม่ได้) คืน null
 *   (version เพิ่มอย่างเดียว = คงตัวเลขเดิมไว้จนผลใหม่มา)
 * - โหมด fixture: นับจาก state.newLeadsDemo แบบเดียวกับรายการ (demoNewLeads) วันนี้ = state.today
 */
export function useNewLeadCounts(owner: string | null, brand: string | null, version = 0): NewLeadCounts | null {
  const { live, meId, today, newLeadsDemo } = useAppState();
```

2. deps ของ `useEffect` โหลดจริง: `[live, owner, brand, key, version, handleAuthError]`
3. `useMemo` ของโหมด fixture:

```ts
  const demo = useMemo(
    () => (live || owner === null ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand, window: '', q: '', page: 0, today }).counts),
    [live, owner, brand, meId, today, newLeadsDemo],
  );
```

- [ ] **Step 2: `components/newLeads/MineTabs.tsx`**

1. import: `import { useCallback, useState } from 'react';` (บรรทัดใหม่ต่อจาก `import { useSearchParams } …`)
2. ใน `MineTabs()` แทนบรรทัด `const counts = useNewLeadCounts(owner, b || null);` ด้วย:

```tsx
  // version: เพิ่มหลังบันทึก/ส่งข้อความในแท็บลูกค้าใหม่ → โหลดรายการ + ตัวเลข (แท็บ/ชิป) ใหม่
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const counts = useNewLeadCounts(owner, b || null, version);
```

3. แทน `<NewLeadsPanel shared={{ owner, counts }} />` ด้วย `<NewLeadsPanel shared={{ owner, counts, version, bump }} />`

- [ ] **Step 3: แทนทั้งไฟล์ `components/newLeads/NewLeadsPanel.tsx`**

```tsx
'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { POOL_DEBOUNCE_MS } from '@/components/campaigns/PoolPanel';
import { SelectionBar } from '@/components/campaigns/SelectionBar';
import { useOutreachMax } from '@/components/campaigns/useOutreachMax';
import { CopyNameButton } from '@/components/leads/ContactBar';
import { ChIcon } from '@/components/ui/ChIcon';
import { FilterButton, FilterSheet } from '@/components/ui/FilterSheet';
import { DueTag, StatusBadge } from '@/components/ui/StatusBadge';
import { errorMessage } from '@/lib/api/errors';
import { rowsTotal } from '@/lib/api/map';
import { getNewLeads } from '@/lib/api/rpc';
import { PAGE, PATHS } from '@/lib/constants';
import { pageBrand } from '@/lib/domain/brand';
import { lastContactText, nlPageCheck, nlSetPage, nlToggle } from '@/lib/domain/newLeadFollow';
import {
  demoNewLeads, emptyNewLeadsText, FOLLOW_CHIPS, mapNewLead, newLeadsFiltered, newLeadsSheetCount, ownerParam, ownerPickReps, STAGE_OPTIONS,
  STAGE_WORD, stageDetail, WINDOW_CHIPS, windowLabel,
  type NewLead, type NewLeadCounts, type NewLeadFollowFilter, type NewLeadStageFilter, type NewLeadWindowFilter,
} from '@/lib/domain/newLeads';
import { selectionBar } from '@/lib/domain/outreach';
import { canNext, clampPage, keepTotal, pageRange } from '@/lib/domain/pool';
import { fmtDT } from '@/lib/format';
import { platLabel } from '@/lib/jst';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { NewLeadHistoryModal } from './NewLeadHistoryModal';
import { NewLeadLogModal } from './NewLeadLogModal';
import { NewLeadSendModal } from './NewLeadSendModal';
import { useNewLeadCounts } from './useNewLeadCounts';

/** ของที่ MineTabs ถือไว้: owner เริ่มต้น + จำนวนของ owner นั้น + version (เพิ่มหลังบันทึก/ส่ง = โหลดใหม่) */
export interface NewLeadsShared { owner: string; counts: NewLeadCounts | null; version: number; bump: () => void }

/**
 * แท็บ "ลูกค้าใหม่" ของ /mine — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order (dsales_new_leads_list)
 * - ชิป ทั้งหมด / เร่งด่วน / หลุดกรอบ + จำนวน (dsales_new_leads_counts) · ค้นชื่อ debounce 300 ms · 50 แถว/หน้า
 * - สถานะดีล (tag hot_/warm_/cold_ ใน JST — ไม่ใช่กลุ่ม RFM): ป้ายในแถว · ชิป "Hot N" กับช่องเลือกสถานะดีลใช้ state เดียวกัน
 *   (กดชิป = Hot ↔ ทั้งหมด, เลือก Warm/Cold/ยังไม่มีสถานะ ในช่องเลือกแล้วชิปไม่กด) และกรองร่วมกับชิปเวลาตอบ (AND)
 * - การติดตาม (spec 2026-12-04-new-leads-follow-up): คอลัมน์สถานะติดตาม + วันนัด + "รอส่ง" + ติดต่อล่าสุด · ปุ่ม บันทึก / ส่งข้อความ
 *   · คลิกแถว (นอกปุ่ม/ช่องเลือก) = ประวัติ · ชิป ยังไม่ได้ตาม N / นัดวันนี้ N / ไม่สนใจ/ติดต่อไม่ได้ (AND กับชิปอื่น)
 *   · ช่องเลือก + SelectionBar → ส่งเป็นชุด (สูงสุดตาม outreach_max_batch) · ไม่เข้า Direct Sale / ไม่นับค่าคอม
 * - มือถือ: ช่องเลือกสถานะดีล (+ ตัวกรองเจ้าของของหัวหน้า: ของฉัน / ทั้งทีม / ไม่มี tag / รายเซลล์) อยู่ในแผ่นตัวกรอง
 *   โหมดดูในมุมมองเซลล์ = ของเซลล์คนนั้น (ไม่มีตัวกรองเจ้าของ) · 1 ลีด = 1 การ์ด (.cards.nl-cards) ปุ่มอยู่ท้ายการ์ด
 * - ไม่มีปุ่มจอง: เจ้าของมาจาก tag Admin_* ใน JST (ไม่มี tag = ไปติด tag ใน JST)
 * - shared = จำนวนที่ MineTabs โหลดไว้แล้ว (ตัวเลขบนแท็บ) ของ owner เริ่มต้น — owner เดียวกันใช้ชุดนั้น ไม่โหลดซ้ำ
 */
export function NewLeadsPanel({ shared }: { shared: NewLeadsShared }) {
  const { live, isAdmin, reps, meId, today, brand: scopeBrand, newLeadsDemo } = useAppState();
  const { forUser } = useActor();
  const { handleAuthError, openModal } = useActions();
  const { version, bump } = shared;
  const b = pageBrand(scopeBrand);
  const [win, setWin] = useState<NewLeadWindowFilter>('');
  const [stage, setStage] = useState<NewLeadStageFilter>('');
  const [follow, setFollow] = useState<NewLeadFollowFilter>('');
  const [pick, setPick] = useState('');
  const [q, setQ] = useState('');
  const [qKey, setQKey] = useState('');
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [sel, setSel] = useState<Map<string, NewLead>>(() => new Map());
  const headBox = useRef<HTMLInputElement>(null);
  const max = useOutreachMax(sel.size > 0);
  const closeSheet = useCallback(() => setSheet(false), []);
  const owner = ownerParam({ isAdmin, forUser, pick });
  const [data, setData] = useState<{ rows: NewLead[]; total: number | null; err: string }>({ rows: [], total: null, err: '' });
  const [loading, setLoading] = useState(live);

  // เปลี่ยนแบรนด์ใหญ่ / เจ้าของ (รวมสลับ "ดูในมุมมองเซลล์" ในเมนูซ้าย) = กลับหน้าแรก + ล้างที่เลือก (ปรับระหว่าง render จึงโหลดครั้งเดียว)
  const scopeKey = `${b}|${owner}`;
  const [prevScope, setPrevScope] = useState(scopeKey);
  if (prevScope !== scopeKey) {
    setPrevScope(scopeKey);
    setPage(0);
    setSel(new Map());
  }

  useEffect(() => {
    if (q === qKey) return;
    const t = setTimeout(() => {
      setPage(0);
      setQKey(q);
    }, POOL_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, qKey]);

  // จำนวนบนชิป: ไม่ขึ้นกับชิป/คำค้นที่เลือก · owner เริ่มต้นใช้ชุดของ MineTabs
  const ownCounts = useNewLeadCounts(owner === shared.owner ? null : owner, b || null, version);
  const counts = owner === shared.owner ? shared.counts : ownCounts;

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    setData((d) => ({ ...d, err: '' }));
    getNewLeads({ owner, brand: b || null, window: win, stage, follow, search: qKey, offset: page * PAGE })
      .then((rows) => {
        if (alive && clampPage(page, rows.length) !== page) {
          setPage((p) => (p === page ? clampPage(p, 0) : p)); // หน้าเกินท้าย (รายการหดระหว่างดู) → ถอยหนึ่งหน้า (โหลดซ้ำเอง)
          return;
        }
        if (alive) setData((d) => ({ rows: rows.map(mapNewLead), total: keepTotal(rowsTotal(rows), rows.length, page, d.total), err: '' }));
      })
      .catch((e: unknown) => {
        // ไม่คงแถว/จำนวนของรอบก่อนไว้ใต้แถบ error
        if (alive && !handleAuthError(e)) setData({ rows: [], total: null, err: 'โหลดลูกค้าใหม่ไม่สำเร็จ: ' + errorMessage(e) });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [live, owner, b, win, stage, follow, qKey, page, version, handleAuthError]);

  const demo = useMemo(
    () => (live ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand: b || null, window: win, stage, follow, today, q: qKey, page })),
    [live, newLeadsDemo, owner, meId, b, win, stage, follow, today, qKey, page],
  );
  const rows = demo ? demo.rows : data.rows;
  const total = demo ? demo.total : data.total;
  const busy = !demo && loading;
  const failed = !demo && !!data.err;
  const filtered = newLeadsFiltered({ win, stage, follow, q: qKey, isAdmin, forUser, pick });
  const sheetCount = newLeadsSheetCount({ stage, isAdmin, forUser, pick });
  const emptyText = emptyNewLeadsText({ busy, filtered, failed });
  const pageState = nlPageCheck(sel, rows);
  const bar = selectionBar(sel.size, max);
  useEffect(() => {
    if (headBox.current) headBox.current.indeterminate = pageState === 'some';
  }, [pageState]);
  const pickWin = (v: NewLeadWindowFilter) => {
    setWin((x) => (x === v ? '' : v));
    setPage(0);
  };
  const pickStage = (v: NewLeadStageFilter) => {
    setStage(v);
    setPage(0);
  };
  const pickFollow = (v: NewLeadFollowFilter) => {
    setFollow((x) => (x === v ? '' : v));
    setPage(0);
  };
  const hotN = counts ? counts.hot : null;
  const hotOn = stage === 'hot';

  const openLog = (l: NewLead) => openModal(<NewLeadLogModal lead={l} type="chat" onDone={bump} />, 'sm');
  const openHistory = (l: NewLead) => openModal(<NewLeadHistoryModal lead={l} onLog={() => openLog(l)} />, 'sm');
  const openSend = (leads: NewLead[]) => openModal(<NewLeadSendModal leads={leads} onSent={() => { setSel(new Map()); bump(); }} />);
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, l: NewLead) => {
    if ((e.target as HTMLElement).closest('button, a, input, label, select, summary')) return;
    openHistory(l);
  };

  const filterFields = (
    <div className="filter-fields">
      <select id="nl-stage" className="select" aria-label="สถานะดีล" value={stage} onChange={(e) => pickStage(e.target.value as NewLeadStageFilter)}>
        {STAGE_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{`สถานะดีล: ${o.label}`}</option>)}
      </select>
      {isAdmin && !forUser ? (
        <select id="nl-owner" className="select" aria-label="เจ้าของ" value={pick} onChange={(e) => { setPick(e.target.value); setPage(0); }}>
          <option value="">ของฉัน</option>
          <option value="all">ทั้งทีม</option>
          <option value="none">ไม่มี tag</option>
          {ownerPickReps(reps, meId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      ) : null}
    </div>
  );

  return (
    <>
      <div className="toolbar">
        <label className="search wide has-filter" htmlFor="nl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="nl-q" type="search" placeholder="ค้นหาชื่อแชต" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <FilterButton id="nl-filter-btn" count={sheetCount} onClick={() => setSheet(true)} />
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
          <button type="button" className={`chip stage-chip ${hotOn ? 'active' : ''}`} data-stage="hot" data-n={hotN ?? undefined} aria-pressed={hotOn}
            title="สถานะดีล Hot (tag hot_ ใน JST)" onClick={() => pickStage(hotOn ? '' : 'hot')}>
            <span className="dot stage-dot hot" aria-hidden="true" /><span className="lbl">Hot</span>
            {hotN !== null ? <span className="count num">{hotN.toLocaleString('th-TH')}</span> : null}
          </button>
          {FOLLOW_CHIPS.map((c, i) => {
            const n = c.count && counts ? counts[c.count] : null;
            const on = follow === c.value;
            return (
              <button key={c.value} type="button" className={`chip follow-chip ${i === 0 ? 'lead' : ''} ${on ? 'active' : ''}`} data-follow={c.value}
                data-n={n ?? undefined} aria-pressed={on} onClick={() => pickFollow(c.value)}>
                <span className="lbl">{c.label}</span>{n !== null ? <span className="count num">{n.toLocaleString('th-TH')}</span> : null}
              </button>
            );
          })}
        </div>
        {sheet ? null : filterFields}
        <span className="sub num" id="nl-count">{busy || total == null ? '' : `${total.toLocaleString('th-TH')} คน`}</span>
      </div>
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap cards nl-cards">
        <table>
          <thead>
            <tr>
              <th className="sel-col" style={{ width: 1 }}>
                <input ref={headBox} type="checkbox" id="nl-sel-page" aria-label="เลือกทุกแถวในหน้านี้" disabled={!rows.length}
                  checked={pageState === 'all' && rows.length > 0} onChange={(e) => setSel((m) => nlSetPage(m, rows, e.target.checked))} />
              </th>
              <th>ชื่อแชต</th><th>ช่องทาง</th><th>เวลาตอบ</th><th>การติดตาม</th><th>สถานะดีล</th><th>มาจากโฆษณา</th><th>ข้อความล่าสุดของลูกค้า</th><th>tag</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((l) => {
              const w = windowLabel(l);
              const detail = stageDetail(l.stageTag);
              const last = lastContactText(l);
              return (
                <tr key={l.msId} data-ms={l.msId} className={sel.has(l.msId) ? 'sel' : undefined} onClick={(e) => onRowClick(e, l)}>
                  <td className="sel-col">
                    <input type="checkbox" data-nl-sel={l.msId} aria-label={`เลือก ${l.name}`} checked={sel.has(l.msId)} onChange={() => setSel((m) => nlToggle(m, l))} />
                  </td>
                  <td className="c-name">
                    <span className="name-line">
                      <button type="button" className="cust-name" data-nl-open={l.msId} onClick={() => openHistory(l)}>{l.name}</button>
                      {l.chatName ? <CopyNameButton text={l.chatName} /> : null}
                    </span>
                  </td>
                  <td className="c-ch"><span className="nl-ch"><ChIcon p={l.platform} size={16} /><span className="sub">{l.page || platLabel(l.platform)}</span></span></td>
                  <td className="c-win"><span className={`tag nl-win ${w.tone}`} data-win={l.win}>{w.text}</span></td>
                  <td className="c-follow">
                    <div className="nl-follow" data-follow={l.followStatus}>
                      <span className="nl-follow-line">
                        <StatusBadge status={l.followStatus} />
                        {l.queued ? <span className="tag nl-queued" title="มีข้อความรอ worker ส่ง">รอส่ง</span> : null}
                      </span>
                      {l.followStatus === 'callback' ? <DueTag callback={l.callbackDate} today={today} /> : null}
                      {last ? <div className="sub nl-last" title={last}>{last}</div> : null}
                    </div>
                  </td>
                  <td className={l.stage ? 'c-stage' : 'c-stage m-off'}>
                    {l.stage ? (
                      <span className="nl-stage" title={`สถานะดีล: ${l.stageTag ?? STAGE_WORD[l.stage]}`}>
                        <span className={`stage-pill ${l.stage}`} data-stage={l.stage}>{STAGE_WORD[l.stage]}</span>
                        {detail ? <span className="sub">{detail}</span> : null}
                      </span>
                    ) : <span className="sub">—</span>}
                  </td>
                  <td className={l.adTitle ? 'c-ad' : 'c-ad m-off'}>{l.adTitle ? <span className="sub" title={l.postId ? `post ${l.postId}` : undefined}><span aria-hidden="true">📣</span> {l.adTitle}</span> : <span className="sub">—</span>}</td>
                  <td className="c-msg"><div className="nl-msg">{l.lastText || '—'}</div><div className="sub num">{fmtDT(l.lastAt)}</div></td>
                  <td className="c-tag">{l.ownerTag ? <span className="tag">{l.ownerTag}</span> : <span className="sub">ไม่มี tag</span>}</td>
                  <td className="c-act">
                    <div className="nl-act">
                      <button type="button" className="btn sm" data-nl-log={l.msId} onClick={() => openLog(l)}>บันทึก</button>
                      <button type="button" className="btn sm primary" data-nl-send={l.msId} onClick={() => openSend([l])}>ส่งข้อความ</button>
                    </div>
                  </td>
                </tr>
              );
            }) : emptyText ? (
              <tr><td colSpan={10} className="empty">{emptyText}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        <button className="btn sm" data-nl="prev" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← ก่อนหน้า</button>
        <span className="sub num">{pageRange(page, rows.length, total)}</span>
        <button className="btn sm" data-nl="next" disabled={!canNext(page, rows.length, total)} onClick={() => setPage((p) => p + 1)}>ถัดไป →</button>
      </div>
      {sheet ? (
        <FilterSheet onClose={closeSheet} onClear={() => { setPick(''); setStage(''); setPage(0); }} canClear={sheetCount > 0}
          doneText={busy || total == null ? 'ดูผลลัพธ์' : `ดูลูกค้า ${total.toLocaleString('th-TH')} คน`}>
          {filterFields}
        </FilterSheet>
      ) : null}
      <SelectionBar count={sel.size} max={max} onClear={() => setSel(new Map())} onSend={() => { if (bar.canSend) openSend([...sel.values()]); }} />
    </>
  );
}
```

- [ ] **Step 4: CSS ใน `styles/app.css`**

(a) ต่อจากบรรทัด `.chip.stage-chip::before { … }` (บล็อก 3 บรรทัด ก่อน `.mine-tabs { align-self: flex-start; }`) เพิ่ม:

```css
/* new-lead follow-up: follow status (badge + "รอส่ง" + due date + last contact), row buttons, follow chips (divider like the stage chip) */
.nl-follow { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-width: 0; }
.nl-follow-line { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.nl-last { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.tag.nl-queued { color: var(--info); background: var(--info-soft); font-weight: 600; }
.tag.nl-worker-tag { color: var(--violet); background: var(--violet-soft); font-weight: 600; }
.nl-act { display: flex; gap: 6px; justify-content: flex-end; white-space: nowrap; }
.nl-cards tbody tr[data-ms] { cursor: pointer; }
.chip.follow-chip.lead { position: relative; margin-left: 9px; }
.chip.follow-chip.lead::before {
  content: ""; position: absolute; left: -9px; top: 50%; width: 1px; height: 20px; margin-top: -10px; background: var(--border-strong);
}
#nl-history .nl-follow-line { margin-bottom: 10px; }
#nl-history .tl-note { white-space: pre-wrap; }
```

(b) ในบล็อก `@media (max-width: 760px)` แทนบล็อกการ์ดลูกค้าใหม่เดิม (ตั้งแต่คอมเมนต์ `/* /mine new-lead card: …` จนถึง `.nl-cards td.c-msg .nl-msg { max-width: none; }`) ด้วย:

```css
  /* /mine new-lead card: [check] name + reply clock, follow status, deal stage (hidden when none), channel / ad (hidden when none) /
     last message / tag, then the two buttons across the card */
  .nl-cards tbody tr { grid-template-columns: auto minmax(0, 1fr) max-content; }
  .nl-cards td.sel-col { grid-row: 1 / span 2; }
  .nl-cards td.c-name { grid-column: 2; grid-row: 1; }
  .nl-cards td.c-win { grid-column: 3; grid-row: 1; padding-left: 8px; text-align: right; }
  .nl-cards td.c-follow, .nl-cards td.c-stage, .nl-cards td.c-ch, .nl-cards td.c-ad, .nl-cards td.c-msg, .nl-cards td.c-tag { grid-column: 2 / -1; }
  .nl-cards td.c-follow { grid-row: 2; }
  .nl-cards .nl-follow { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .nl-cards .nl-last { max-width: none; white-space: normal; }
  .nl-cards .nl-stage { flex-direction: row; align-items: center; gap: 6px; }
  .nl-cards .nl-stage .sub { max-width: none; font-size: 13px; }
  .nl-cards td.c-ch, .nl-cards td.c-ad { font-size: 13px; }
  .nl-cards td.c-ad { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nl-cards td.c-msg .nl-msg { max-width: none; }
  .nl-cards td.c-act { grid-column: 1 / -1; padding-top: 4px; }
  .nl-cards .nl-act { justify-content: stretch; }
  .nl-cards .nl-act .btn { flex: 1; min-height: var(--tap); }
```

(สีทั้งหมดเป็นตัวแปรจาก `styles/tokens.css` ที่ใช้อยู่แล้วใน `app.css`: `--info`, `--info-soft`, `--violet`, `--violet-soft`, `--border-strong`, `--tap`)

- [ ] **Step 5: ตรวจ**

Run: `npm run typecheck` → ไม่มี error · Run: `npm run lint` → ไม่มี error/warning ใหม่ · Run: `npm test` → PASS
Run: `Select-String -Path components\newLeads\*.tsx,lib\domain\newLeadFollow.ts -Pattern "lib/fixtures"` → ไม่พบ (กฎ guard)

- [ ] **Step 6: Commit**

```bash
git add components/newLeads/NewLeadsPanel.tsx components/newLeads/MineTabs.tsx components/newLeads/useNewLeadCounts.ts styles/app.css
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): follow-up column, row actions, selection and follow chips on the new-lead tab" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: e2e (โหมด fixture) + mobile-fit

**Files:**
- Modify: `e2e/new-leads.spec.ts` (ต่อท้ายไฟล์ — test เดิมไม่แก้: ห้องของ Dev MPD ยัง 5 ห้อง ลำดับเดิม เพราะห้องใหม่ Fon Ch. เป็นของเซลล์อื่น และห้องที่ไม่ใช่ "ไม่สนใจ/ติดต่อไม่ได้" ใช้ลำดับเดิม)

- [ ] **Step 1: ต่อท้าย `e2e/new-leads.spec.ts`**

```ts
// ---------- การติดตามลูกค้าใหม่ (spec 2026-12-04-new-leads-follow-up) ----------
// ข้อมูลตัวอย่าง: แพรวา นัดวันนี้ · Mild กำลังติดตาม (มีแถวที่ worker ส่ง) · Nok รอส่ง · แม่น้องข้าวปั้น / Ploy ยังไม่ติดต่อ
const nlRow = (page: import('@playwright/test').Page, ms: number) => page.locator(`.nl-cards tbody tr[data-ms="${ms}"]`);
const nlNames = (page: import('@playwright/test').Page) => page.locator('.nl-cards .cust-name');

async function openNewTab(page: import('@playwright/test').Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto(`${APP}/mine?tab=new`);
  await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
  await expectAllBrands(page);
  await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);
}

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead follow: status column, log a callback, history (${size.tag})`, async ({ page }) => {
    await openNewTab(page, size);
    // สถานะติดตามในแถว
    await expect(nlRow(page, 990001).locator('.nl-follow .badge')).toHaveText('รอติดต่อ');
    await expect(nlRow(page, 990001).locator('.nl-follow .due')).toHaveText('นัดวันนี้ 4/11/2026');
    await expect(nlRow(page, 990001).locator('.nl-last')).toContainText('ติดต่อล่าสุด: Dev MPD');
    await expect(nlRow(page, 990003).locator('.nl-queued')).toHaveText('รอส่ง');
    await expect(nlRow(page, 990003).locator('.nl-follow .badge')).toHaveText('ยังไม่ติดต่อ');
    await expect(page.locator('#nl-chips [data-follow="todo"] .count')).toHaveText('3');
    await expect(page.locator('#nl-chips [data-follow="today"] .count')).toHaveText('1');

    // บันทึก Nok: รอติดต่อ ไม่ใส่วัน → เตือน · ใส่วันนี้ → บันทึก (ในหน่วยความจำ)
    await nlRow(page, 990003).locator('[data-nl-log]').click();
    await expect(page.locator('#nl-log-form')).toBeVisible();
    await expect(page.locator('#nl-log-help')).toHaveText('ยอดนี้ไม่นับเป็นค่าคอม Direct Sale · บันทึกของลูกค้าใหม่แยกจากหน้า Direct Sale');
    await expect(page.locator('#nl-seg [data-t="chat"]')).toHaveClass(/active/);
    await expect(page.locator('#nl-f-res')).toHaveValue('ตอบกลับแล้ว');
    await page.locator('#nl-f-status').selectOption('callback');
    await expect(page.locator('#nl-cb-wrap')).toBeVisible();
    await page.locator('#nl-log-save').click();
    await expect(page.locator('#toast')).toHaveText('เลือกวันที่นัดติดต่อก่อนบันทึก');
    await page.locator('#nl-f-cb').fill('2026-11-04');
    await page.locator('#nl-f-interest').fill('เก้าอี้หัดนั่ง');
    await page.locator('#nl-log-save').click();
    await expect(page.locator('#nl-log-form')).toHaveCount(0);
    await expect(page.locator('#toast')).toContainText('บันทึกแล้ว');
    await expect(page.locator('#toast')).toContainText('โหมด fixture: ไม่ได้บันทึกลง Supabase');
    await expect(nlRow(page, 990003).locator('.nl-follow .badge')).toHaveText('รอติดต่อ');
    await expect(nlRow(page, 990003).locator('.nl-follow .due')).toHaveText('นัดวันนี้ 4/11/2026');
    await expect(page.locator('#nl-chips [data-follow="today"] .count')).toHaveText('2');
    await expect(page.locator('#nl-chips [data-follow="todo"] .count')).toHaveText('2');

    // ชิปนัดวันนี้ (กรองร่วมกับชิปอื่น) → Nok (เร่งด่วน) ก่อนแพรวา
    await page.locator('#nl-chips [data-follow="today"]').click();
    await expect(page.locator('#nl-chips [data-follow="today"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(nlNames(page)).toHaveText(['Nok Natcha', 'คุณแพรวา']);
    await page.locator('#nl-chips [data-follow="today"]').click();
    await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);

    // ประวัติของ Nok (คลิกชื่อ) → 1 รายการ · ปุ่มบันทึกในประวัติเปิดฟอร์ม
    await nlRow(page, 990003).locator('[data-nl-open]').click();
    await expect(page.locator('#nl-history')).toBeVisible();
    await expect(page.locator('#nl-history .timeline li')).toHaveCount(1);
    await expect(page.locator('#nl-history .timeline li').first()).toContainText('ตอบกลับแล้ว');
    await expect(page.locator('#nl-history .timeline li').first()).toContainText('นัดติดต่อ 4/11/2026');
    await page.locator('#nl-history-log').click();
    await expect(page.locator('#nl-log-form')).toBeVisible();
    await expect(page.locator('#nl-f-interest')).toHaveValue('เก้าอี้หัดนั่ง');
    await page.locator('#nl-log-form [data-close]').first().click();
    await expect(page.locator('#nl-log-form')).toHaveCount(0);

    // ประวัติของ Mild (คลิกแถว) → 2 รายการ ใหม่สุด = แถวที่ worker ส่ง
    await nlRow(page, 990002).locator('td.c-msg').click();
    await expect(page.locator('#nl-history .timeline li')).toHaveCount(2);
    await expect(page.locator('#nl-history .timeline li').first()).toContainText('ส่งผ่าน worker');
    await expect(page.locator('#nl-history .timeline li').first()).toContainText('ส่งข้อความแล้ว');
  });
}

test('new-lead follow: closing a sale removes the room from the list', async ({ page }) => {
  await openNewTab(page, { width: 1440, height: 900 });
  await expect(page.locator('#nl-chips [data-win="expired"] .count')).toHaveText('1');
  await nlRow(page, 990005).locator('[data-nl-log]').click();
  await page.locator('#nl-f-status').selectOption('won');
  await expect(page.locator('#nl-won-wrap')).toBeVisible();
  await page.locator('#nl-f-bills').fill('312345');
  await page.locator('#nl-f-amount').fill('1290');
  await page.locator('#nl-log-save').click();
  await expect(page.locator('#toast')).toContainText('ปิดการขายแล้ว ห้องนี้ออกจากรายการลูกค้าใหม่');
  await expect(page.locator('.nl-cards tbody tr')).toHaveCount(4);
  await expect(nlRow(page, 990005)).toHaveCount(0);
  await expect(page.locator('#nl-chips [data-win="expired"] .count')).toHaveText('0');
  await expect(page.locator('#nl-chips [data-follow="todo"] .count')).toHaveText('2');
});

test('new-lead follow: send one room with a template', async ({ page }) => {
  await openNewTab(page, { width: 1440, height: 900 });
  await nlRow(page, 990001).locator('[data-nl-send]').click();
  await expect(page.locator('#nl-send-brand')).toHaveValue('bebeplay');
  await expect(page.locator('#nl-send-template')).toHaveValue('');
  await page.locator('#nl-send-template').selectOption('tpl-bebe-1');
  await expect(page.locator('#nl-send-text')).toHaveValue(/^สวัสดีค่ะ \{ชื่อ\} 😊 แอดมิน \{ร้าน\} เองค่ะ/);
  await expect(page.locator('#nl-send-list [data-preview="990001"]')).toContainText('สวัสดีค่ะ คุณแพรวา 😊 แอดมิน Bebeplayofficial เองค่ะ');
  await expect(page.locator('#nl-send-summary')).toHaveText('จะส่ง 1 ห้อง · ข้าม 0 ห้อง');
  await expect(page.locator('#nl-send-go')).toHaveText('ส่ง 1 ห้อง');
  await page.locator('#nl-send-go').click();
  await expect(page.locator('#toast')).toContainText('เข้าคิวส่งข้อความ 1 ห้อง');
  await expect(page.locator('#nl-send-go')).toHaveCount(0);
  await expect(nlRow(page, 990001).locator('.nl-queued')).toHaveText('รอส่ง');
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead follow: batch send with skipped rooms (${size.tag})`, async ({ page }) => {
    await openNewTab(page, size);
    for (const ms of [990002, 990003, 990004]) await page.locator(`input[data-nl-sel="${ms}"]`).check();
    await expect(page.locator('#sel-bar')).toContainText('เลือก 3 คน');
    await page.locator('#sel-send').click();
    await page.locator('#nl-send-text').fill('สวัสดีค่ะ {ชื่อ}');
    // Mild ทักมาเกิน 24 ชม. (FB) · Nok มีข้อความรอส่ง · แม่น้องข้าวปั้น (LINE) ส่งได้
    await expect(page.locator('#nl-send-summary')).toHaveText('จะส่ง 1 ห้อง · ข้าม 2 ห้อง');
    await expect(page.locator('#nl-skip-list [data-skip="990002"]')).toContainText('เลยกรอบส่งของ Meta');
    await expect(page.locator('#nl-skip-list [data-skip="990003"]')).toContainText('มีข้อความรอส่งอยู่แล้ว');
    await expect(page.locator('#nl-send-list [data-preview="990004"]')).toContainText('สวัสดีค่ะ แม่น้องข้าวปั้น');
    await expect(page.locator('#nl-send-go')).toHaveText('ส่ง 1 ห้อง');
    await page.locator('#nl-send-go').click();
    await expect(page.locator('#toast')).toContainText('เข้าคิวส่งข้อความ 1 ห้อง · ข้าม 2 ห้อง');
    await expect(page.locator('#sel-bar')).toHaveCount(0);
    await expect(nlRow(page, 990004).locator('.nl-queued')).toHaveText('รอส่ง');
    await expect(page.locator('input[data-nl-sel]:checked')).toHaveCount(0);
  });
}

test('new-lead follow: follow-up chips (todo, closed)', async ({ page }) => {
  await openNewTab(page, { width: 1440, height: 900 });
  await page.locator('#nl-chips [data-follow="todo"]').click();
  await expect(nlNames(page)).toHaveText(['Nok Natcha', 'แม่น้องข้าวปั้น', 'Ploy P.']);
  await page.locator('#nl-chips [data-follow="todo"]').click();
  // หัวหน้า ทั้งทีม: ไม่สนใจ/ติดต่อไม่ได้ = Fon Ch. (ของเซลล์อื่น) และอยู่ท้ายรายการเมื่อไม่กดชิป
  await page.locator('#nl-owner').selectOption('all');
  await page.locator('#nl-chips [data-follow="closed"]').click();
  await expect(nlNames(page)).toHaveText(['Fon Ch.']);
  await expect(nlRow(page, 990009).locator('.nl-follow .badge')).toHaveText('ไม่สนใจ');
  await page.locator('#nl-chips [data-follow="closed"]').click();
  await expect(page.locator('.nl-cards tbody tr')).toHaveCount(9);
  await expect(nlNames(page).last()).toHaveText('Fon Ch.');
});
```

- [ ] **Step 2: รัน e2e ของแท็บลูกค้าใหม่**

Run: `npx playwright test e2e/new-leads.spec.ts`
Expected: ผ่านทั้งหมด (test เดิม 7 + ใหม่ 7 = 14) · ถ้าล้มที่ข้อความ toast ให้ดูว่า toast ถูกแทนด้วย toast อื่นก่อนตรวจหรือไม่ (ใช้ `toContainText` อยู่แล้ว)

- [ ] **Step 3: มือถือ + หน้าส่งข้อความเดิม + ภาพหน้าตั้งค่า**

Run: `npx playwright test e2e/mobile-fit.spec.ts` → ผ่าน (`/mine?tab=new` ไม่เลื่อนแนวนอน, แถวชิปแถวเดียว, ปุ่มบนหน้า ≥ 44px — ปุ่มในการ์ด `min-height: var(--tap)`)
Run: `npx playwright test e2e/outreach.spec.ts` → ผ่าน (Direct Sale ไม่เปลี่ยน)
Run: `npx playwright test e2e/visual-parity.spec.ts -g "setup matches"` →
- ผ่าน = จบ
- ล้มที่ภาพ `setup-desktop.png` / `setup-mobile.png` (SELF baseline) เพราะคำอธิบายตัวแปร template ยาวขึ้น 1 รายการ (`{โฆษณา}`): เปิดภาพ diff ใน `test-results/` ตรวจว่าต่างเฉพาะบรรทัดตัวแปร แล้วรัน `npx playwright test e2e/visual-parity.spec.ts -g "setup matches" --update-snapshots=changed` และแจ้งผู้ใช้ในรายงานว่าอัปเดตภาพนี้ (ถ้าต่างจุดอื่น **หยุด** รายงานผู้ใช้)
- (ภาพที่ล้มอยู่แล้วก่อนงานนี้ตาม `CLAUDE.md` — `send-outreach-*` / `outreach-*` — ไม่เกี่ยว ไม่ต้องอัปเดต)

- [ ] **Step 4: Commit**

```bash
git add e2e/new-leads.spec.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "test(e2e): new-lead follow-up log, history, single and batch send" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(ถ้าอัปเดตภาพตั้งค่าใน Step 3 ให้ `git add e2e/__screenshots__/` ภาพนั้นใน commit เดียวกัน)

---

### Task 12: เอกสาร + ตรวจรอบสุดท้าย

**Files:**
- Modify: `CLAUDE.md`
- Modify: `docs/DATABASE.md`

- [ ] **Step 1: `CLAUDE.md`**

1. ในโครง Architecture แทนบรรทัด
`  newLeads/                     # MineTabs (/mine ลูกค้าเก่า/ใหม่), NewLeadsPanel (แท็บลูกค้าใหม่ ?tab=new)`
ด้วย
`  newLeads/                     # MineTabs (/mine ลูกค้าเก่า/ใหม่), NewLeadsPanel (แท็บลูกค้าใหม่ ?tab=new), NewLeadLogModal / NewLeadHistoryModal / NewLeadSendModal`
2. แทนบรรทัด
`  domain/                       # period, leads, log, campaigns, pool, dashboard, setup, newLeads (ฟังก์ชันล้วน มี test)`
ด้วย
`  domain/                       # period, leads, log, campaigns, pool, dashboard, setup, newLeads, newLeadFollow (ฟังก์ชันล้วน มี test)`
3. ต่อจาก bullet `20261204110000_dsales_new_leads_stage.sql` (ก่อน bullet `20261123140000_dsales_reset_trial_data.sql`) เพิ่ม:

```markdown
  - `20261204120000_dsales_new_lead_follow.sql` — **ติดตามลูกค้าใหม่ (บันทึก + ส่งข้อความ)** (spec `docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md`, แผน `docs/superpowers/plans/2026-12-04-new-leads-follow-up.md`): **ไม่สร้าง `dsales_leads` และไม่เขียน `dsales_interactions`** (ค่าคอม Direct Sale ไม่นับซ้ำ) · ตาราง `dsales_new_lead_follow` (1 แถว/ห้อง: สถานะ ชุดเดียวกับลีด, วันนัด, สินค้าที่สนใจ, ข้อมูลปิดการขาย, ติดต่อล่าสุด) + `dsales_new_lead_logs` (ประวัติ, `outreach_id` = แถวที่ worker ส่ง) ภายใน ไม่มี grant · `dsales_new_lead_log(...)` บันทึก (ไม่สนใจต้องมีหมายเหตุ, รอติดต่อต้องมีวันนัด, ปิดการขายไม่บังคับบิล; หัวหน้าบันทึกห้องของเซลล์ → `rep_id` = เจ้าของห้อง, `logged_by` = หัวหน้า) · `dsales_new_lead_history(p_ms)` (เซลล์ = ห้องของตัวเอง, หัวหน้า = ทุกห้อง) · `dsales_new_lead_send_preview` / `dsales_new_lead_send(p_ms[], p_template, p_text, p_for)` ใช้คิวเดิม `kind = 'new_lead'` (ไม่มีเบอร์ · ข้าม `window_closed` ตาม setting `new_lead_send_window_hours` = 24 เฉพาะ FB/IG, LINE/TikTok/WebChat ไม่มีกรอบ · `already_queued` · `wrong_brand` · `closed` · `not_owner` · `no_room`) · `dsales_worker_report` แยกทาง `kind`: new_lead ส่งสำเร็จ → log "ส่งข้อความแล้ว" + สถานะ new → following (โหมดทดสอบไม่เขียน) · `dsales_worker_claim` คำนำหน้าโหมดทดสอบใช้ `'ห้อง ' || ms_id` เมื่อไม่มีชื่อ/เบอร์ · `dsales_outreach_batches_mine` (หน้า `/outreach`) เฉพาะ `kind = 'customer'` · template มีตัวแปร `{โฆษณา}` (Direct Sale แทนด้วยค่าว่าง) · list/counts ของแท็บลูกค้าใหม่ drop + create ใหม่: list คืน `follow_status` / `callback_date` / `interest` / `last_contact_at` / `last_rep_name` / `queued` + ตัวกรอง `p_follow` (`todo` / `today` / `closed`), ห้องปิดการขายหายจากรายการ, ไม่สนใจ/ติดต่อไม่ได้อยู่ท้าย · counts คืน `todo` / `today` · เว็บ: คอลัมน์การติดตาม + ปุ่ม บันทึก / ส่งข้อความ, คลิกแถว = ประวัติ, ช่องเลือก + `SelectionBar` ส่งเป็นชุด, ชิป ยังไม่ได้ตาม / นัดวันนี้ / ไม่สนใจ-ติดต่อไม่ได้ · โหมด fixture เขียนในหน่วยความจำ (`setNewLeadsDemo`); test `36_new_lead_follow.sql`, e2e `e2e/new-leads.spec.ts`
```

- [ ] **Step 2: `docs/DATABASE.md`**

1. ในตารางของตาราง ต่อจากแถว `| \`dsales_new_leads\` | …` เพิ่ม 2 แถว:

```markdown
| `dsales_new_lead_follow` | ms_id (PK), status (`new`/`following`/`callback`/`lost`/`unreachable`/`won`), callback_date, interest, closed_bills, closed_amount, closed_at, last_contact_at, last_rep_id, updated_at | ภายใน — ไม่มี grant · สถานะติดตามของห้องลูกค้าใหม่ (ไม่มีแถว = `new`) เขียนผ่าน `dsales_new_lead_log` / `dsales_worker_report` เท่านั้น |
| `dsales_new_lead_logs` | id, ms_id, type (`call`/`chat`), result, note, status_after, due, rep_id, logged_by, outreach_id, created_at | ภายใน — ไม่มี grant · ประวัติการติดต่อของห้องลูกค้าใหม่ (**แยกจาก `dsales_interactions` — ไม่นับค่าคอม**) อ่านผ่าน `dsales_new_lead_history` |
```

2. แทนแถว `| \`dsales_outreach_queue\` | id, batch_id, lead_id, phone_normalized, …` ช่องคอลัมน์ให้มี `kind (\`customer\`/\`new_lead\`)` ต่อจาก `batch_id` และต่อท้ายช่องหมายเหตุ ` · \`kind = 'new_lead'\` = ห้องลูกค้าใหม่ (ไม่มีเบอร์/ลีด, \`phone_normalized\` null)` — ทำแบบเดียวกันกับแถว `dsales_outreach_batches` (`kind` ต่อจาก id, หมายเหตุ ` · \`brand\` / \`template_id\` null ได้เฉพาะ \`new_lead\``)
3. ในหัวข้อ "### ลูกค้าใหม่ (new leads)" ต่อท้าย (หลัง bullet **สถานะดีล**):

```markdown
- **ติดตาม + ส่งข้อความ** (migration `20261204120000_dsales_new_lead_follow.sql`, test `supabase/tests/36_new_lead_follow.sql`, แผน `docs/superpowers/plans/2026-12-04-new-leads-follow-up.md`): บันทึก/ประวัติ/ส่งข้อความของห้องลูกค้าใหม่ **ไม่สร้าง `dsales_leads` และไม่เขียน `dsales_interactions`** · สถานะใน `dsales_new_lead_follow` (ชุดเดียวกับลีด) + ประวัติใน `dsales_new_lead_logs` · ส่งผ่านคิวเดิม `kind = 'new_lead'` (worker ไม่ต้องแก้ — ใช้ `target_ms_id`) · กรอบส่ง FB/IG = setting `new_lead_send_window_hours` (24 — แยกจาก `meta_window_hours` 168 ของ Direct Sale) LINE/TikTok/WebChat ไม่มีกรอบ · worker รายงาน sent → log "ส่งข้อความแล้ว" (`outreach_id`) + new → following (โหมดทดสอบไม่เขียน) · รายการ: ปิดการขาย (`won`) หายจากรายการ, ไม่สนใจ/ติดต่อไม่ได้อยู่ท้าย (ไม่นับใน urgent/expired) · ประวัติ: เซลล์อ่านห้องของตัวเอง หัวหน้าอ่านทุกห้อง
```

4. ในตาราง RPC แทนแถว `dsales_new_leads_list(...)` และ `dsales_new_leads_counts(...)` ด้วย:

```markdown
| `dsales_new_leads_list(p_owner, p_brand, p_window, p_search, p_limit, p_offset, p_stage, p_follow)` | ลีดใหม่ (ห้องแชตที่ยังไม่มี order และยังไม่ปิดการขายในเว็บ) + `stage` / `stage_tag` / `win` / `hours_left` / `silent_days` / `follow_status` / `callback_date` / `interest` / `last_contact_at` / `last_rep_name` / `queued` / `total_count` · `p_owner` = `me` (ค่าเริ่ม) / `all` / `none` (หัวหน้า, ไม่ใช่ = `forbidden`) / uuid ของสมาชิก (ตัวเอง หรือหัวหน้าดูแทนเซลล์ ผ่าน `dsales_actor`; ไม่ใช่ uuid = `invalid_owner`) · `p_window` = null / `urgent` / `expired` (อื่น = `invalid_window`; ไม่นับห้องไม่สนใจ/ติดต่อไม่ได้) · `p_stage` = null / `hot` / `warm` / `cold` / `none` (อื่น = `invalid_stage`) · `p_follow` = null / `todo` (ยังไม่ติดต่อ) / `today` (นัดวันนี้หรือเลยนัด) / `closed` (ไม่สนใจ/ติดต่อไม่ได้) (อื่น = `invalid_follow`) · ค้นชื่อแชตแบบมีคำนั้น · เรียง: มีกรอบใกล้หมดก่อน → ไม่มีกรอบ เงียบนานก่อน → หลุดกรอบ ล่าสุดก่อน → ไม่สนใจ/ติดต่อไม่ได้ ติดต่อล่าสุดก่อน · 1–200 แถว/หน้า (ค่าเริ่ม 50) | `/mine?tab=new` |
| `dsales_new_leads_counts(p_owner, p_brand)` | จำนวน `total` / `urgent` / `expired` / `hot` / `todo` / `today` ของขอบเขตเดียวกัน (ไม่ขึ้นกับชิป/คำค้น) | `/mine?tab=new` (ชิป) |
| `dsales_new_lead_log(p_ms, p_type, p_result, p_note, p_status, p_callback, p_interest, p_bills, p_amount, p_closed_at, p_for)` | บันทึกการติดต่อห้องลูกค้าใหม่ → `dsales_new_lead_logs` + `dsales_new_lead_follow` (ไม่แตะ `dsales_interactions`) · error `not_found` / `forbidden` / `invalid_type` / `invalid_status` / `callback_required` / `note_required` / `invalid_amount` | popup บันทึก (แท็บลูกค้าใหม่) |
| `dsales_new_lead_history(p_ms)` | ประวัติของห้อง ใหม่สุดก่อน (+ ชื่อเซลล์/ผู้บันทึก, `outreach_id` ของแถวที่ worker ส่ง) · เซลล์ = ห้องของตัวเอง หัวหน้า = ทุกห้อง | popup ประวัติ |
| `dsales_new_lead_send_preview(p_ms, p_template, p_text, p_for)` | ข้อความรายห้องหลังแทนตัวแปร (`{ชื่อ}` `{ร้าน}` `{โฆษณา}`; `{สินค้าล่าสุด}` = ว่าง) + `skip` (`not_found` / `not_owner` / `closed` / `wrong_brand` / `already_queued` / `no_room` / `window_closed`) — ไม่เขียนอะไร · ≤ `outreach_max_batch` ห้อง | popup ส่งข้อความ |
| `dsales_new_lead_send(p_ms, p_template, p_text, p_for)` | เข้าคิว `kind = 'new_lead'` (ชุดใหม่ 1 ชุด, ไม่มีห้องเข้าคิว = `batch_id` null) คืน `{batch_id, queued, skipped}` | popup ส่งข้อความ |
```

5. ใน bullet **ติดตาม + ส่งข้อความ** ที่เพิ่มในข้อ 3 ต่อท้ายประโยค: ` · \`dsales_new_lead_send_plan(p_ms, p_template, p_text, p_actor, p_any)\` ภายใน (ไม่มี grant) ใช้ร่วมกันโดย preview / send` (ไฟล์นี้ไม่มีหัวข้อฟังก์ชันภายในแยก)

- [ ] **Step 3: ตรวจรอบสุดท้าย** (ตามลำดับ)

```bash
npm run typecheck
npm run lint
npm test
npx playwright test e2e/new-leads.spec.ts e2e/mobile-fit.spec.ts e2e/outreach.spec.ts
npm run build
npm run check:fixtures
```

Expected: ทุกคำสั่งผ่าน · `npm run build` ต้องรัน**หลัง** e2e เสมอ (e2e เขียนทับ `.next`) แล้วจึง `check:fixtures` · `Select-String -Path components\newLeads\*.tsx,lib\domain\*.ts -Pattern "lib/fixtures"` ไม่พบ

- [ ] **Step 4: Commit + รายงานผู้ใช้**

```bash
git add CLAUDE.md docs/DATABASE.md
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "docs: new-lead follow-up in CLAUDE.md and DATABASE.md" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

รายงานผู้ใช้: migration ที่ apply แล้ว, ผล test 36/34/35 + regression, ผล e2e (และภาพตั้งค่าที่อัปเดตถ้ามี), สิ่งที่ยังไม่ทำ (AI ข้อ 7, หน้าดู/ยกเลิกคิวของลูกค้าใหม่, ข้อความ "24 ชม." ใน popup ส่งเป็นค่าคงที่) · **ไม่ push / ไม่ merge** จนกว่าผู้ใช้สั่ง
