# ลูกค้าใหม่ (แผน 2): โพสต์โฆษณา + Product Segment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ห้องลูกค้าใหม่ที่ทักมาจากโฆษณา Facebook ได้ป้าย "หมวด › รุ่น" ของสินค้าที่ลูกค้าสนใจ (จากโพสต์โฆษณาที่กดเข้ามา) และหัวหน้าจัดการโพสต์ → สินค้า ได้ที่หน้า `/setup/ad-posts`

**Architecture:** ตารางภายใน `dsales_ad_post_rooms` (โพสต์ × ห้อง) สรุปจาก `iim_messages` แบบ incremental ตาม id ข้อความ + `dsales_ad_posts` (1 แถว/โพสต์ ข้อมูลที่หัวหน้า/AI ตั้ง) + `dsales_product_segments` (รายการหมวด › รุ่น) · แท็บลูกค้าใหม่อ่านป้ายผ่าน join `dsales_new_leads.post_id → dsales_ad_posts.segment_id` ตอนอ่าน (ตั้งหมวดใหม่มีผลทันที ไม่ต้องรอ refresh) · AI ระบุหมวดครั้งเดียวด้วยสคริปต์ใน `tools/ad-posts/` ไม่ใช่โค้ดในแอป

**Tech Stack:** Supabase Postgres (plpgsql, pg_cron) ผ่าน MCP · Next.js 15 / React 19 / TypeScript strict · Vitest · Playwright

**Spec:** `docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md` (ส่วน 4-แผน 2, 5-แผน 2, 6, 8)

**Branch:** `feat/ad-posts-segments` จาก `main` (2026-12-15)

**กฎของ repo (จาก `CLAUDE.md`):** test ล้มก่อน → dry run ในธุรกรรมเดียว → `apply_migration` → test ผ่าน → regression ทีละไฟล์ · RPC ใหม่ `security definer` + `set search_path = dsales, public` + `dsales_uid()` + revoke/grant · ตารางภายในห้าม grant · ข้อความบนจอภาษาไทย · สีจาก `styles/tokens.css` เท่านั้น · ห้าม push/merge/apply production โดยไม่ถาม

---

## ต่างจาก spec (ตัดสินใจตอนเขียนแผน 2026-12-15)

1. **ไม่แก้ `dsales_refresh_new_leads()`** — PR #16 (`claude/new-leads-line-120d-20261209r3`, ยังไม่ apply) แก้ฟังก์ชันนี้อยู่ ถ้าแผน 2 แก้ด้วยจะชนกัน จึงแยกเป็น `dsales_refresh_ad_posts()` แล้วให้ cron job `dsales-refresh-new-leads` เรียกต่อท้าย (`select dsales.dsales_refresh_new_leads(); select dsales.dsales_refresh_ad_posts();`)
2. **นับห้องแบบ incremental** — สแกน `open_ad` ทั้งตารางใช้ ~3 วินาที (วัด 2026-12-15: 62.8k ข้อความ, 493 โพสต์) หนักเกินสำหรับทุก 30 นาที จึงเก็บคู่ โพสต์ × ห้อง ใน `dsales_ad_post_rooms` และสแกนเฉพาะข้อความ `id > ad_posts_last_msg_id` (ครั้งแรกเต็มตารางใน migration)
3. **เลขไฟล์ test = `38_ad_posts.sql`** — `35_` ถูกใช้แล้ว (`35_new_leads_stage.sql`) และ PR #16 จอง `37_`
4. **ตัวกรองบนแท็บลูกค้าใหม่ใช้ "หมวด"** (`p_category` เลือกหมวดแล้วได้ทุกรุ่นในหมวด, `none` = ยังไม่ระบุ/ไม่ได้มาจากโฆษณา)
5. **จับคู่แอด → ชุดโฆษณา / แคมเปญ จาก `public.fb_ads_*` แทนช่อง Ads ID ที่กรอกเอง** (ผู้ใช้เลือก 2026-12-15) — ตารางเหล่านี้ระบบอื่น sync จาก Meta ทุกวันอยู่แล้ว ไม่ต้องเรียก Meta API เอง
   - กติกา (`dsales_fb_ad_match(title, date)`): ชื่อแอดในแชตตรงกับ `fb_ads_ads.name` (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) → อยู่แคมเปญเดียว = `name` · หลายแคมเปญแต่มีแคมเปญเดียวที่ `fb_ads_insights_daily.spend > 0` วันที่คลิก (เวลาไทย) = `spend` · ยังซ้ำ = `ambiguous` (แสดง "ระบุไม่ได้" ไม่เดา) · ไม่เจอ = `none`
   - **คำนวณตอนอ่าน ไม่เก็บ** เพราะ insights sync วันละครั้ง ถ้าเก็บตอน refresh ข้อความวันนี้จะค้างเป็น ambiguous · จับคู่หลังตัดหน้าแล้ว (≤ 200 แถว)
   - ข้อมูลจริง 2026-12-15: ห้องจากแอด 21,794 ห้อง จับคู่ชื่อได้ 97.7% · 90 วันล่าสุด จับคู่ได้ 97% และผ่านกติกา spend วันเดียวกัน 95.5% · ชื่อแอด 72 ชื่ออยู่หลายแคมเปญ
   - แท็บลูกค้าใหม่คืนแคมเปญของแอดล่าสุด (last touch) และแอดแรก (first touch = โพสต์ที่ห้องเห็นก่อนสุดใน `dsales_ad_post_rooms`)
   - ชื่อแคมเปญมีชื่อสินค้า (เช่น `bebeplay-fence-hugbear`, `hosttail-cat`) → Task 6 ใช้ชื่อแคมเปญ/ชุดโฆษณาเป็นข้อมูลหลักให้ AI ระบุหมวด › รุ่น
   - "ลูกค้า" = 1 ห้องแชต (`ms_id`) คนเดียวทักหลายเพจได้หลายแถว

## Seed หมวด › รุ่น (ต้องให้ผู้ใช้ตรวจก่อน apply)

หมวดจาก `public.product_data.category` (ตัด null, `0`, Dummy, อะไหล่, บริการ, ขนส่งและดำเนินการ, งานปูพื้น, เฟอร์นิเจอร์ / Built-in, สินค้านอกแบรนด์ เช่น สก็อตเทป ขนตา อาหารเสริม · รวม `Beding` เข้ากับ `Bedding`, `Pet Supplies` เข้ากับ `Pet Accessories`):

Baby Fence (คอกกั้นเด็ก) · Baby Toy (ของเล่นเด็กเล็ก) · Pet Mat (แผ่นรองสัตว์เลี้ยง) · Custom playground · Pet Fence (คอกสัตว์เลี้ยง) · Baby Chair (เก้าอี้สำหรับเด็ก) · Bedding (ที่นอนเด็ก) · Baby Accessories (อุปกรณ์ของใช้สำหรับเด็ก) · Playmat (ที่นอน เสื่อรองคลาน) · Tableware (อุปกรณ์ทานอาหาร) · Safety (อุปกรณ์ความปลอดภัย) · Pet Food (อาหารสัตว์เลี้ยง) · Baby Bed (เตียงนอนเด็ก) · Pet Furniture (เฟอร์นิเจอร์สัตว์เลี้ยง) · Baby Bath (อุปกรณ์ในห้องน้ำ) · Baby Furniture (เฟอร์นิเจอร์เด็ก) · Playspace · Baby Snack (อาหารเด็กและทารก) · Pet Feeders (อุปกรณ์ให้อาหาร) · Maternity (อุปกรณ์สำหรับแม่) · Playyard (ของเล่นสนาม) · Baby Stroller (รถเข็นสำหรับเด็ก) · Pet Bathroom (ห้องน้ำสัตว์เลี้ยง) · Pet Accessories (อุปกรณ์สัตว์เลี้ยง) · Slip mat (แผ่นกันลื่น) · Cat Litter (ทรายแมว) · Pet Bedsheet (ผ้าปูที่นอนสัตว์เลี้ยง) · Pet Care Products (ผลิตภัณฑ์ดูแลสัตว์เลี้ยง) · Pet Toy (ของเล่นสัตว์เลี้ยง) · Pet Stroller (รถเข็นสัตว์เลี้ยง) · Hygiene Product (ผลิตภัณฑ์ทำความสะอาดเด็ก)

รุ่นหลัก (ทุกตัวอยู่ในหมวด Baby Fence ตาม `product_data`): Homie · HugBear · HugBear-Robin Bird · Octopus · Baby Steps 4in1

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `supabase/migrations/20261215100000_dsales_ad_posts.sql` | ตาราง 3 ตัว, seed, refresh, RPC 4 ตัว, list ลูกค้าใหม่คืนหมวด/รุ่น + `p_category`, cron |
| Create `supabase/tests/38_ad_posts.sql` | SQL test |
| Modify `lib/api/types.ts`, `lib/api/rpc.ts` | ชนิดและ wrapper ของ RPC ใหม่ + `p_category` |
| Create `lib/domain/adPosts.ts` + `adPosts.test.ts` | map แถว, ป้าย หมวด › รุ่น, ตัวกรองโหมด fixture |
| Modify `lib/domain/newLeads.ts` (+ test) | `segmentLabel` ในแถวลูกค้าใหม่ |
| Create `lib/fixtures/adPosts.ts` | ข้อมูลตัวอย่าง (โหมด fixture) |
| Create `app/(app)/setup/ad-posts/page.tsx`, `components/setup/AdPostsPage.tsx` | หน้า `/setup/ad-posts` |
| Modify `lib/routes.ts`, `components/setup/SetupPage.tsx` | route + ลิงก์จากหน้าตั้งค่า |
| Modify `components/newLeads/NewLeadsPanel.tsx` | ป้าย หมวด › รุ่น + ตัวกรองหมวด |
| Modify `styles/app.css` | `.ad-posts`, `.nl-seg` |
| Create `tools/ad-posts/` | สคริปต์ AI ระบุครั้งเดียว + ผลลัพธ์ |
| Modify `CLAUDE.md`, `docs/DATABASE.md` | เอกสาร |

---

### Task 1: SQL test (ต้องล้มก่อน)

**Files:** Create `supabase/tests/38_ad_posts.sql`

- [ ] เขียน test (`begin; … rollback;`, ห้องทดสอบ ms_id ติดลบ `-9381…`, ข้อความ id ติดลบไม่ได้เพราะ incremental ใช้ `id >` → ใช้ id = max(id)+n)
  - ดึง `post_id` / `ad_title` จากข้อความที่ `params` escape เพี้ยน (`\\\"`) ได้
  - refresh ครั้งแรกสร้างโพสต์ + `rooms` ถูก, รอบสองไม่มีอะไรใหม่ = `upserted = 0`, ข้อความโฆษณาใหม่ของห้องเดิมไม่เพิ่ม `rooms`, ห้องใหม่เพิ่ม
  - ชื่อโฆษณาเปลี่ยน → `ad_title` = ชื่อล่าสุด
  - refresh ไม่ทับ `segment_id` / `source` ที่ตั้งไว้
  - `dsales_ad_post_set` หัวหน้าได้ (`source = 'manual'`), เซลล์ได้ `forbidden`, segment ที่ปิดใช้ = `invalid_segment`
  - `dsales_fb_ad_match`: name / spend / ambiguous / none (แทรกแอดทดสอบใน `fb_ads_*` แล้ว rollback)
  - `dsales_ad_posts_list`: กรอง `unset` / หมวด / ค้นชื่อ, เรียงยังไม่ระบุก่อนแล้วห้องมากก่อน
  - `dsales_product_segment_save`: เพิ่ม/แก้ชื่อ/ปิดใช้ (หัวหน้า), ซ้ำ = `duplicate_segment`
  - `dsales_new_leads_list(..., p_category)` คืน `segment_category` / `segment_model` และกรองหมวด / `none` ได้, เรียกแบบเดิม 8 อาร์กิวเมนต์ยังได้
  - ตารางใหม่ `authenticated` อ่านตรงไม่ได้
- [ ] รันด้วย `execute_sql` → ต้องล้ม (function ไม่มี)

### Task 2: Migration

**Files:** Create `supabase/migrations/20261215100000_dsales_ad_posts.sql`

- [ ] ตาราง `dsales_product_segments` (unique `lower(category), lower(coalesce(model, ''))`), `dsales_ad_posts`, `dsales_ad_post_rooms` — revoke all จาก `authenticated`/`anon` + เปิด RLS ไม่มี policy
- [ ] seed ตามรายการข้างบน
- [ ] `dsales_refresh_ad_posts()` (ภายใน, advisory lock, incremental) + backfill ครั้งแรก
- [ ] RPC `dsales_ad_posts_list(p_filters jsonb)`, `dsales_ad_post_set(p_post_id, p_segment_id)`, `dsales_fb_ad_match` (ภายใน), `dsales_product_segments_list()`, `dsales_product_segment_save(p_id, p_category, p_model, p_active)`
- [ ] drop + create `dsales_new_leads_list` เพิ่ม `p_category` ต่อท้าย และคืน `segment_category`, `segment_model`
- [ ] cron `dsales-refresh-new-leads` เรียก `dsales_refresh_ad_posts()` ต่อท้าย
- [ ] dry run (`begin;` + migration + test + `rollback;`) แล้ววัดเวลา refresh incremental (เป้า < 0.5 วินาที)
- [ ] **ถามผู้ใช้ก่อน** แล้ว `apply_migration` name `dsales_ad_posts` → รัน 38 ผ่าน → regression 34, 35, 36 ทีละไฟล์

### Task 3: ชนิด + wrapper + domain (เขียน test ก่อน)

- [ ] `lib/domain/adPosts.test.ts`: `segmentLabel` (`หมวด › รุ่น`, ไม่มีรุ่น = หมวดอย่างเดียว, ตัดวงเล็บภาษาไทยออกในป้ายสั้น), `validAdId`, `filterAdPostsDemo`
- [ ] `lib/domain/adPosts.ts`, `lib/api/types.ts` (`AdPostJson`, `ProductSegmentJson`), `lib/api/rpc.ts` (`getAdPosts`, `setAdPost`, `getProductSegments`, `saveProductSegment`, `getNewLeads` ส่ง `p_category`)

### Task 4: หน้า `/setup/ad-posts`

- [ ] route + title ใน `lib/routes.ts`, ลิงก์จากหน้าตั้งค่า
- [ ] `AdPostsPage`: ตาราง (ชื่อโฆษณา + ลิงก์โพสต์, ห้อง, เห็นล่าสุด, select หมวด › รุ่น, ชุดโฆษณา / แคมเปญ (หรือ "ระบุไม่ได้"), ป้าย AI/แก้เอง, ปุ่มบันทึกทีละแถว), ตัวกรองเริ่ม "ยังไม่ระบุ", ค้นชื่อ, เซลล์อ่านอย่างเดียว, ส่วนจัดการรายการหมวด › รุ่น
- [ ] ไม่เลื่อนแนวนอนที่ 390px (ตารางเป็นการ์ดบนมือถือ)

### Task 5: ป้ายบนแท็บลูกค้าใหม่

- [ ] `NewLeadsPanel`: ป้าย `หมวด › รุ่น` แทน "—" + ตัวกรองหมวดใน `FilterSheet`

### Task 6: AI ระบุครั้งเดียว (`tools/ad-posts/`)

- [ ] สคริปต์อ่านต่อโพสต์ `ad_title` + ข้อความแอดมิน 3 แรก + ลูกค้า 2 แรก จาก ≤ 8 ห้อง → Claude เลือก segment หรือเว้นว่าง → เขียนผลเป็นไฟล์
- [ ] **สรุปผลให้ผู้ใช้ดูก่อน** → SQL ครั้งเดียว (`source = 'ai'`) หลังผู้ใช้ตกลง

### Task 7: ตรวจ + เอกสาร

- [ ] `npm run typecheck`, `npm run lint`, `npm test`
- [ ] e2e `/setup/ad-posts` 1440 + mobile-fit, `/mine?tab=new` baseline ใหม่ (บนเครื่องที่โหลดฟอนต์ได้)
- [ ] `CLAUDE.md` (รายการ migration), `docs/DATABASE.md`
