# P2 AI Sales Assistant: AI ร่างข้อความ + วิเคราะห์ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เซลล์กด "AI ร่าง" บนห้องลูกค้าใหม่หรือลีดลูกค้าเก่า → AI ร่างข้อความจากข้อมูลในฐานข้อมูลเราเท่านั้น → เซลล์ตรวจ แก้ แล้วกดส่งผ่านคิว worker JST เดิม · และให้ AI วิเคราะห์ (สรุปแชต + next action, สถานะลีดสำหรับเซลล์) โดยคุมงบและข้อมูลส่วนตัว

**หลักของ Direct Sale (ผู้ใช้ 2026-12-16):** เครื่องมือช่วยเซลล์ ขุดแชตไม่ให้ลูกค้าหลุด ตามลูกค้าเก่า และปิดการขาย — ไม่ใช่บอทตอบลูกค้า (chatbot เป็นอีกโปรเจกต์) · **AI ร่าง/ชี้เป้าเท่านั้น เซลล์เป็นคนตรวจและกดส่งเสมอ ไม่มีโหมดส่งอัตโนมัติ** · ข้อเท็จจริงในข้อความ (ราคา สเปก โปร รีวิว) ต้องมาจากฐานข้อมูลเรา

**ตำแหน่งใน Notion (Direct Sale App → Feature List, Phase "P2 AI Sales Assistant"):** #43 กติกาความปลอดภัย AI · #33 ข้อมูลแชตสำหรับ AI · #39 AI ร่างข้อความ Personalize · #40 น้ำเสียงต่อแบรนด์ · #35 เซลล์ใช้ AI วิเคราะห์ลีดตัวเอง · #36 สรุปแชต + next action · #34 วิเคราะห์อัตโนมัติตามรอบ · #38 หน้าตรวจผล AI · **ไม่อยู่ในแผนนี้:** #41 ร่างด้วย persona CDP (รอ P3), #42 ร่างรายคนสำหรับส่งเป็นชุด, #37 ป้าย "ลูกค้าสนใจ"

**ต่อจาก:** แผน 2 (`2026-12-15-new-leads-plan-2-ad-posts.md`) และแผน 2.5 (`2026-12-16-new-leads-plan-2-5-product-catalog.md` — `dsales_segment_catalog`) · **ร่างข้อความลีดเก่า (Task 4) ไม่ต้องรอแผน 2.5** เริ่มได้ก่อน

**Tech Stack:** Next.js 15 route handler ฝั่ง server + Claude API (`ANTHROPIC_API_KEY`, โครงเดียวกับ `app/api/ai/lead-status/route.ts`) · Supabase Postgres ผ่าน MCP · TypeScript strict · Vitest · Playwright

**กฎของ repo (จาก `CLAUDE.md`):** test ล้มก่อน → dry run ในธุรกรรมเดียว → `apply_migration` → test ผ่าน → regression ทีละไฟล์ · RPC ใหม่ `security definer` + `set search_path = dsales, public` + `dsales_uid()` + revoke/grant · ตารางภายในห้าม grant · ห้ามแก้ schema อื่น · error ระหว่างใช้งานผ่าน `toastError` · ปุ่มที่เขียนข้อมูลใช้ `once()` · ห้าม push/merge/apply production โดยไม่ถาม

---

## ข้อมูลจริง ณ 2026-12-17 (เปลี่ยนขอบเขตของ #33)

- Notion #33 บันทึกไว้ (26 พ.ย.) ว่า "สุ่ม 32 ห้อง ไม่มีข้อความ 31 ห้อง" → **ตรวจใหม่แล้วไม่จริงสำหรับงานนี้:**
  - ลูกค้าใหม่ 7,433 ห้อง มีข้อความใน `dsales_chat_messages_v` ครบทุกห้อง (เฉลี่ย 19 ข้อความ/ห้อง; `dir` = admin 104k / customer 38k; `fmt` image 59k = แอดมินส่งรูปสินค้าแล้วเห็นได้)
  - ลีดเก่าที่มีเจ้าของและยังไม่ won 396 ลีด มีห้อง 393 มีข้อความ 390
- จึง**ไม่สร้างตัวดึงแชต JST ใหม่ในแผนนี้** — ใช้ `iim_messages` (ผ่าน view ที่แก้เวลาแล้ว) + แสดงความสดของแชต (`iim_sessions.fetched_at`) ข้างปุ่ม AI · ปุ่ม Refresh ต่อห้องผ่าน worker ทำเมื่อเซลล์เจอแชตค้างจริง (Task 9 ทางเลือก)
- ข้อจำกัดที่ยังอยู่: ตัวดึง iim (bbps-crm) ได้ ≤ 200 ห้อง/รอบ และข้ามบางรอบ → แชตช้าได้ ~1–2 ชม.

## ตัวอย่างใช้งานหลัก (ผู้ใช้ 2026-12-16) — ต้องผ่านเป็น e2e / ตรวจด้วยตา

1. ห้องลูกค้าใหม่ สถานะดีล `warm_*` (กำลังเทียบสินค้า)
2. ทักมาจากแอด Homie / Baby Steps 4in1 (ป้าย หมวด › รุ่น)
3. แอดมินเคยส่งรูปและรายละเอียดไปแล้ว
4. ใกล้หลุดกรอบ 7 วัน → AI ร่าง: จุดขายที่**ยังไม่ได้บอก** + รีวิวจริง (ไม่มีชื่อผู้รีวิว) + ลิงก์หลัก
5. เซลล์ตรวจ แก้ แล้วกดส่ง → เข้าคิว worker เดิม นับผลงานเซลล์ตามเดิม

---

## ตัดสินใจตอนเขียนแผน (2026-12-17)

1. **ร่างทีละห้อง/ลีด ตอนเซลล์กดเท่านั้น** ไม่ร่างล่วงหน้า ไม่ร่างเป็นชุด (#42 ภายหลัง) → ค่าใช้จ่ายตามการใช้จริง
2. **route เดียว `POST /api/ai/draft`** (ไม่ stream; ร่างเดียวสั้น) · context มาจาก RPC `dsales_ai_draft_context` ที่ตรวจสิทธิ์เหมือนหน้าอื่น (เซลล์ = ห้อง/ลีดของตัวเอง, หัวหน้า = ทุกห้อง + ดูในมุมมองเซลล์ผ่าน `p_for`)
3. **ห้ามข้อเท็จจริงนอก context:** prompt บังคับ + ตรวจหลังร่าง (`guardDraft`): ตัวเลขราคา (`฿`, `บาท`) ต้องอยู่ในช่วงราคาของ catalog, ลิงก์ต้องอยู่ใน catalog, ไม่มีเบอร์โทร/เลขยาว → ไม่ผ่าน = แสดงคำเตือนเหนือช่องข้อความ (ไม่บล็อก เซลล์ตัดสินใจ)
4. **เก็บร่างไว้วัดผล** ตาราง `dsales_ai_drafts` (ภายใน): ข้อความที่ AI ร่าง, ข้อความที่ส่งจริง, ส่งหรือไม่ → #38 คำนวณ "เซลล์แก้มากแค่ไหน" ได้ · **ไม่เก็บ prompt/แชตที่ส่งให้ AI** (เก็บแค่ token)
5. **งบ AI รวมทุกปุ่ม** ใน `dsales_ai_runs` (เพิ่มคอลัมน์ `kind`: `status` / `draft` / `summary`) + setting `ai_monthly_budget_usd` (หยุดทุกปุ่มเมื่อเกิน) + `ai_draft_daily_per_user` (เริ่ม 50) · เพดานเดิม `ai_daily_limit` 300 ลีด/วัน ใช้กับ `status` เท่านั้น
6. **โมเดล** = setting `ai_draft_model` เริ่ม `claude-haiku-5-5` (ถูก เร็ว เหมือนปุ่มวิเคราะห์เดิม) · เทียบคุณภาพภาษาไทยกับ `claude-sonnet-5-5` ใน Task 0 ด้วยห้องจริง 10 ห้อง แล้วให้ผู้ใช้เลือก
7. **ส่งต่อด้วย flow เดิม** — ลูกค้าใหม่: `NewLeadSendModal` (ห้องเดียว) · ลูกค้าเก่า: `SendOutreachModal` (คนเดียว) · RPC ส่งเดิมเพิ่ม `p_draft_id uuid default null` ต่อท้าย (เรียกแบบเดิมได้) เพื่อผูกร่างกับคิว
8. **เลขไฟล์ test 40–44** (`39_` = แผน 2.5) · **P3 (CDP) ใช้ 45 ขึ้นไป** — ตกลงกับ dev ที่รับ P3

## ไม่อยู่ในแผนนี้

- #41 ร่างด้วย persona CDP (อายุลูก แต้ม ประกัน) — รอ P3 ทำ `Persona จาก CDP` เสร็จ แล้วเพิ่ม persona เข้า `dsales_ai_draft_context` เป็นช่องใหม่
- #42 ร่างรายคนสำหรับส่งเป็นชุด, #37 ป้าย "ลูกค้าสนใจ"
- ตัวแปร template `{สินค้า}` / `{ลิงก์}` ในการส่งเป็นชุด และการส่งรูปผ่าน worker (ต้องทดสอบ JST ก่อน)

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `supabase/tests/40_ai_governance.sql`, `41_ai_draft.sql`, `42_ai_summary.sql` | SQL test |
| Create `supabase/migrations/…_dsales_ai_governance.sql` | `dsales_ai_runs.kind`, settings งบ, `dsales_ai_quota(p_kind)` |
| Create `supabase/migrations/…_dsales_ai_draft.sql` | `dsales_ai_drafts`, `dsales_ai_draft_context`, `dsales_ai_draft_save`, `p_draft_id` ใน RPC ส่ง |
| Create `supabase/migrations/…_dsales_ai_summary.sql` | `dsales_ai_summary_context` / cache สรุป |
| Create `lib/ai/client.ts` | เรียก Claude ฝั่ง server (ย้าย logic ร่วมจาก `lead-status/route.ts`), mask, นับ token |
| Create `lib/domain/aiDraft.ts` + `.test.ts` | prompt, `buildDraftPrompt`, `guardDraft`, ข้อความเตือน |
| Create `lib/domain/aiSummary.ts` + `.test.ts` | prompt สรุป + next action |
| Create `app/api/ai/draft/route.ts`, `app/api/ai/summary/route.ts` | route ฝั่ง server |
| Modify `app/api/ai/lead-status/route.ts` | ใช้ `lib/ai/client.ts` + quota กลาง + เปิดให้เซลล์ (#35) |
| Create `components/ai/AiDraftBox.tsx` | ปุ่ม "AI ร่าง" + คำเตือน + ความสดของแชต ใช้ร่วม 2 popup |
| Modify `components/newLeads/NewLeadSendModal.tsx`, `components/modals/SendOutreachModal.tsx`, `components/modals/CustomerModal.tsx`, `components/newLeads/NewLeadHistoryModal.tsx` | เสียบ `AiDraftBox` / สรุป |
| Modify `components/setup/SetupPage.tsx` | น้ำเสียงต่อแบรนด์ (#40), งบ AI |
| Modify `CLAUDE.md`, `docs/DATABASE.md` | เอกสาร |

---

### Task 0: ตกลงกับผู้ใช้/ทีมก่อนเขียนโค้ด

- [ ] **PDPA (#43):** ข้อสรุปจาก DPO / ฝ่ายกฎหมายเรื่องส่งแชตลูกค้าให้ Claude API — ถ้ายังไม่มี ให้ทำ Task 1–2 ได้ แต่ห้ามเปิดปุ่มให้เซลล์ใน production
- [ ] งบ AI ต่อเดือน (`ai_monthly_budget_usd`) และเพดานร่างต่อคนต่อวัน
- [ ] เทียบโมเดล: ร่างจากห้องจริง 10 ห้อง (ไม่เขียนข้อมูล) ด้วย Haiku 5.5 และ Sonnet 5.5 → ให้ผู้ใช้เลือก
- [ ] #34: AI เปลี่ยนสถานะเองทันที หรือเสนอให้เซลล์กดยืนยัน (Open Question ใน Notion) — ตัดสินก่อน Task 8

### Task 1: กติกาความปลอดภัย + งบกลาง (#43)

- [ ] test `40_ai_governance.sql`: `dsales_ai_quota('draft')` คืนที่เหลือของผู้เรียกวันนี้ + ของทั้งเดือน · เกินต่อคน = `ai_user_limit` · เกินงบเดือน = `ai_budget` · `kind` ผิด = `invalid_kind` · `dsales_ai_runs` ยังอ่านตรงไม่ได้
- [ ] migration: `alter table dsales_ai_runs add column kind text not null default 'status'` + settings + `dsales_ai_quota`
- [ ] `lib/ai/client.ts`: ย้ายการเรียก Claude + `maskDigits` + คิดค่าใช้จ่าย (`aiCost`) จาก `lead-status/route.ts` มาใช้ร่วม · route เดิมทำงานเหมือนเดิม (test เดิมผ่าน)
- [ ] เพิ่มการ mask: ชื่อผู้รีวิว (ไม่ส่งตั้งแต่ RPC), อีเมล, ลิงก์ที่มี token

### Task 2: context สำหรับร่าง (#33 แบบใหม่)

- [ ] test `41_ai_draft.sql` ส่วน context: `dsales_ai_draft_context(p_kind, p_ref, p_for)` — `p_kind` = `new_lead` (ref = ms_id) / `lead` (ref = lead id)
  - คืน: แชตล่าสุด ≤ 40 ข้อความ (`at`, `who` = ลูกค้า/แอดมิน, `fmt`, ข้อความ; รูป/วิดีโอ = `[รูป]` `[วิดีโอ]`; system `open_ad` = `[ทักจากโฆษณา: ชื่อแอด]`) · ความสด `chat_fetched_at` · ช่องทาง เพจ แบรนด์ · ลูกค้าใหม่: สถานะดีล + `stage_tag`, นาฬิกา (`open`/`urgent`/`expired`/`none` + เวลาที่เหลือ), การติดตาม + บันทึก 10 ล่าสุด, หมวด › รุ่น, **catalog ของรุ่น** (`dsales_segment_catalog` — ถ้าแผน 2.5 ยังไม่ apply คืน null) · ลีดเก่า: สถานะลีด, บันทึก 10 ล่าสุด, ประวัติซื้อ 10 รายการ, กลุ่ม RFM, ไม่ซื้อมา N วัน
  - สิทธิ์: เซลล์ห้อง/ลีดของคนอื่น = `not_owner` (คืนเฉพาะ ref) · หัวหน้าได้ทุกห้อง · `p_for` ผ่าน `dsales_actor`
  - ไม่คืนเบอร์โทรในข้อความแชต (mask ตั้งแต่ SQL ด้วย) และไม่คืน `author_name` ของรีวิว
- [ ] วัดเวลา context ห้องที่ข้อความเยอะ (> 300) เป้า < 300 ms

### Task 3: route ร่างข้อความ + กติกา (#39)

- [ ] `lib/domain/aiDraft.test.ts` (เขียนก่อน):
  - `buildDraftPrompt`: ใส่จุดประสงค์ตามสถานการณ์ (ใกล้หลุดกรอบ → ชวนตัดสินใจ; `warm_*` เทียบสินค้า → จุดขายที่ยังไม่ได้บอก + รีวิว; ไม่มี catalog → ไม่พูดสเปก/ราคา) · บอกให้อ่านข้อความแอดมินเดิมแล้ว**ห้ามซ้ำ** · น้ำเสียงแบรนด์จาก setting (#40) · ความยาว ≤ 500 ตัวอักษร · ภาษาไทยสุภาพแบบแชต
  - `guardDraft`: ราคาที่ไม่อยู่ในช่วง catalog = เตือน, ลิงก์นอก catalog = เตือน, เลขยาว = เตือน, ข้อความว่าง = error
  - structured output `{ message, facts_used: string[], note }` — `facts_used` แสดงให้เซลล์เห็นว่า AI ใช้ข้อมูลอะไร
- [ ] `POST /api/ai/draft` `{ kind, ref, for?, goal? }`: ตรวจ session → `dsales_ai_quota('draft')` → context → Claude → `guardDraft` → `dsales_ai_draft_save` (คืน `draft_id`) → `{ draft_id, message, facts_used, warnings, cost }` · error ภาษาไทยผ่าน `toThaiError`
- [ ] migration `…_dsales_ai_draft.sql`: ตาราง `dsales_ai_drafts (id uuid, kind, ref, created_by, for_user, model, message, sent_text, sent_at, queue_id, input_tokens, output_tokens, created_at)` ภายใน · `dsales_ai_draft_save` · drop/create `dsales_new_lead_send` และ `dsales_enqueue_outreach` เพิ่ม `p_draft_id` ต่อท้าย → ตั้ง `sent_text` / `sent_at` / `queue_id`

### Task 4: ปุ่ม "AI ร่าง" ลีดเก่า (เริ่มได้ก่อนแผน 2.5)

- [ ] `AiDraftBox`: ปุ่ม "AI ร่าง" (กันกดซ้ำ) → ใส่ข้อความลงช่องเดิม (ถ้าช่องมีข้อความอยู่ ถามก่อนทับ) · แสดง `facts_used` เป็นชิปเล็ก, คำเตือนจาก `guardDraft`, "แชตอัปเดตล่าสุด HH:MM" · ปุ่ม "ร่างใหม่" · เหลือโควตาวันนี้
- [ ] `SendOutreachModal` เมื่อเลือกลูกค้าคนเดียว + `CustomerModal` (ปุ่ม → เปิด SendOutreachModal พร้อมร่าง) · ส่ง `p_draft_id` ไปกับคิว
- [ ] โหมด fixture: ร่างตัวอย่างคงที่ ไม่เรียก API + ข้อความ "โหมด fixture: ไม่ได้เรียก AI"

### Task 5: ปุ่ม "AI ร่าง" ลูกค้าใหม่ (หลังแผน 2.5)

- [ ] `NewLeadSendModal` เมื่อเลือก 1 ห้อง: `AiDraftBox` + การ์ดสินค้าของแผน 2.5 ด้านบน · ห้อง FB/IG ที่หลุดกรอบ 7 วันแล้ว = ปุ่มปิด (ส่งไม่ได้อยู่แล้ว) พร้อมเหตุผล
- [ ] ตรวจตัวอย่างใช้งานหลัก 5 ขั้นกับห้องจริงในโหมดทดสอบ (`outreach_test_mode` ส่งเข้าห้องทดสอบ) — ให้ผู้ใช้ดูข้อความที่ร่างจริง 5 ห้องก่อนเปิดให้เซลล์

### Task 6: น้ำเสียงและกติกาต่อแบรนด์ (#40)

- [ ] setting `ai_brand_voice` = `{ bebeplay: { tone, rules[], examples[] }, hosttail: {...} }` (เช่น คำลงท้าย, ห้ามสัญญาส่วนลดเอง, โปรโมชันปัจจุบัน) · หัวหน้าแก้ในหน้าตั้งค่า (RPC `dsales_settings_set` เดิมหรือ RPC ใหม่เฉพาะคีย์นี้) · `buildDraftPrompt` อ่านค่านี้

### Task 7: สรุปแชต + next action (#36) และเซลล์ใช้ AI วิเคราะห์ลีดตัวเอง (#35)

- [ ] test `42_ai_summary.sql` + `POST /api/ai/summary` → `{ summary (≤ 3 บรรทัด), next_action, when }` แสดงบนสุดของ `CustomerModal` และ `NewLeadHistoryModal` · cache ตาม id ข้อความล่าสุด (ไม่มีข้อความใหม่ = ไม่เรียก AI ซ้ำ) · นับงบ `kind = 'summary'`
- [ ] `/api/ai/lead-status`: เปิดให้เซลล์กับลีดของตัวเอง (ตรวจใน `dsales_ai_status_context` ว่าเป็นเจ้าของ) + quota ต่อคน · หัวหน้าเหมือนเดิม

### Task 8: วิเคราะห์อัตโนมัติตามรอบ (#34) + หน้าตรวจผล AI (#38)

- [ ] ทำหลัง Task 0 ตัดสินเรื่อง "เปลี่ยนเอง vs เสนอให้ยืนยัน" และหลังมีข้อมูลจาก `dsales_ai_drafts` / ประวัติ AI อย่างน้อย 2 สัปดาห์
- [ ] หน้าตรวจผล: จำนวนร่าง/ส่ง/อัตราแก้ (เทียบ `message` กับ `sent_text`), สถานะที่ AI เปลี่ยนแล้วเซลล์แก้กลับ, ค่าใช้จ่ายรายวัน
- [ ] รอบอัตโนมัติ: cron เบา ๆ เฉพาะลีดที่มีแชต/บิลใหม่ (ใช้ `planAnalysis` เดิม) — ตามกติกา DB ใช้ร่วม อย่าเพิ่มรอบโดยไม่จำเป็น

### Task 9 (ทางเลือก): Refresh แชตต่อห้อง

- [ ] ทำเมื่อเซลล์รายงานว่าแชตไม่ตรงกับ JST บ่อย: ปุ่ม Refresh ใน `AiDraftBox` → worker ดึงข้อความห้องนั้นจาก JST เก็บตารางของ `dsales` (ไม่เขียน `iim_*`)

### Task 10: ตรวจ + เอกสาร + Notion

- [ ] `npm run typecheck`, `npm run lint`, `npm test`, e2e popup ที่ 390 + 1440 + `mobile-fit`
- [ ] `CLAUDE.md`, `docs/DATABASE.md`
- [ ] อัปเดตสถานะ #33 #34 #35 #36 #38 #39 #40 #43 ใน Notion

---

## ประสานกับ P3 CDP Sync & Persona (dev อีกคน)

- **ไฟล์ที่แก้ทั้งสองฝั่ง:** `components/modals/CustomerModal.tsx` (P3 ใส่ persona / P2 ใส่สรุป + ปุ่ม AI ร่าง) · `lib/api/rpc.ts`, `lib/api/types.ts`, `lib/api/errors.ts` · template ข้อความ (P3 #61 ตัวแปร `{ชื่อลูก}` `{แต้ม}` / P2 ภายหลัง `{สินค้า}` `{ลิงก์}`) → แยก section ใน popup เป็น component ของใครของมัน และ rebase บ่อย
- **เลขไฟล์ test:** P2-AI 40–44 · P3 45 ขึ้นไป · migration ใช้ timestamp วันที่ลงมือ (ไม่ชนกัน)
- **#41** (ร่างด้วย persona): ทำหลังทั้งสองฝั่งเสร็จ — P3 คืน persona เป็น RPC ของตัวเอง แล้ว P2 เพิ่มเข้า `dsales_ai_draft_context`
- **consent (#49 ของ P3):** ถ้า P3 ทำตรวจ consent การตลาดเสร็จก่อน ให้ `AiDraftBox` ปิดปุ่มกับลูกค้าที่ไม่ยินยอม

## ข้อจำกัดที่รู้แล้ว

- แชตจาก iim ช้าได้ ~1–2 ชม. → แสดงเวลาอัปเดตล่าสุดข้างปุ่มเสมอ ให้เซลล์เปิด JST ดูก่อนส่ง
- Hosttail ยังไม่มี description/รีวิว (ดูแผน 2.5) → ร่างของ Hosttail พูดได้แค่ชื่อรุ่น ราคา ลิงก์
- AI อาจยังพูดซ้ำสิ่งที่แอดมินส่งเป็นรูป (อ่านรูปไม่ได้ เห็นแค่ `[รูป]`) — ยอมรับได้ในรอบแรก เซลล์ตัดเอง
