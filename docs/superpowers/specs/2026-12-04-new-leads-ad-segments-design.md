# Segment "ลูกค้าใหม่" (ยังไม่มี order) + Product Segment จากโพสต์โฆษณา

> 2026-12-04 · ผู้ใช้อนุมัติแบบในแชตแล้ว (ส่วนที่ 1–3)
> แบ่งทำเป็น 2 แผน: **แผน 1** = Segment ลูกค้าใหม่ + แท็บใน `/mine` · **แผน 2** = โพสต์โฆษณา + Product Segment + AI ระบุครั้งเดียว
> แผน 1 ไม่ต้องรอแผน 2 — ช่อง "สนใจสินค้า" แสดง "—" จนกว่าแผน 2 จะเสร็จ

## 1. เป้าหมาย

1. **ไม่ให้ลีดใหม่หลุด** — ลูกค้าที่ทักมา (ส่วนใหญ่จากโฆษณา Facebook) แต่ยังไม่เคยซื้อ ต้องอยู่ในมือเซลล์และเห็นชัดว่าเหลือเวลาตอบอีกกี่วัน ก่อนเลยกรอบ 7 วันของ Meta (หลังจากนั้นส่งข้อความทาง Messenger ไม่ได้)
2. **รู้ว่าลูกค้าสนใจสินค้าอะไร** — ห้องที่ทักมาจากโฆษณาได้ "หมวด › รุ่น" ของโพสต์นั้นติดมาด้วย เซลล์เลือกข้อความ/โปรได้ตรง

### ไม่อยู่ในงานนี้

- ปุ่ม "รับลีด" ในเว็บ (เจ้าของมาจาก tag `Admin_*` ใน JST อย่างเดียว)
- Product Segment ของห้องที่ไม่ได้มาจากโฆษณา (IG, LINE ที่ไม่มี `open_ad`) และของลูกค้าเก่า
- ดึงข้อมูลจาก Meta API (Ads ID เก็บไว้ใช้ภายหลัง)
- AI จัดกลุ่มโพสต์ใหม่อัตโนมัติทุกวัน (ไม่มีค่าใช้จ่ายรายเดือน — โพสต์ใหม่ ~50–60/เดือน หัวหน้าเติมเอง)
- KPI ลีดใหม่บน Dashboard, ส่งข้อความเป็นชุดหาลีดใหม่
- แก้ช่องโหว่ tag ของห้องที่ผูกด้วย buyer ID (ดูข้อ 7)

## 2. ข้อมูลจริง ณ 2026-12-04

- ห้องที่มีความเคลื่อนไหวใน 30 วัน: Facebook 5,816 · Instagram 1,330 · Shopee 1,049 · LINE 628 · Lazada 80 · TikTok 67 · WebChat 2
- **ห้อง Facebook 89% (5,155) ทักมาจากโฆษณา** ช่องทางอื่นไม่มีข้อความโฆษณาเลย
- ข้อความโฆษณาอยู่ใน `public.iim_messages` เป็น `fmt = 'system'`, `dir = 'customer'` ข้อความ JSON ที่มี `"functionName":"open_ad"` และ `params` (JSON ซ้อนเป็น string) มี `ad_title`, `post_id` — ลิงก์รูป/วิดีโอถูกตัดเป็น `[link]` โดยตัวอัปเดต iim
  - ทั้งหมด 58,555 ข้อความ · 19,697 ห้อง · **476 โพสต์** · 440 ชื่อโฆษณา
  - โพสต์ใหม่ต่อเดือน: ก.ค. 84 · ส.ค. 62 · ก.ย. 51 · ต.ค. 48 · พ.ย. 60
  - ชื่อโฆษณาหลายตัวไม่บอกสินค้า ("VDO3" 2,091 ห้อง, "VDO-ปอม", "แมวคุณปัง") แต่คำตอบของแอดมินในห้องบอกได้ (เช่น "Baby Steps 4in1 รุ่น Homie Full Set")
  - `params` บางแถว parse เป็น JSON ไม่ได้ (escape ผิด) → ดึงด้วย regex `ad_title\\+":\\+"([^"\\]*)` และ `post_id\\+":\\+"([0-9_]+)` (ใช้ได้ครบ 58,555 แถว)
- `iim_sessions.from_ads` ใช้ไม่ได้ (30 วัน = 818 ห้อง เทียบกับ 5,155 จากข้อความ) · `iim_sessions.order_status` ว่างทุกแถว
- `iim_messages.dir` = `customer` / `admin` · ข้อความตัวอักษร `fmt = 'txt'`
- `iim_sessions.tags` เป็น array ของ object `{"text": "...", "color": "..."}` — ห้อง 30 วัน: Admin_Sao 2,761 · Admin_Taew 1,716 · Admin_Pop 1,540 · **ปิดการขาย 592** · แจ้งปัญหา 301 · tag สถานะของทีม เช่น `hot_cfแล้วรอชำระ` 167, `cold_ลูกค้าสนใจสินค้า` 32
- หมวดสินค้าจาก `public.product_data.category` เช่น Baby Fence (คอกกั้นเด็ก) 140 · Baby Toy 130 · Pet Mat 129 · Pet Fence 106 · Baby Chair 70 · Beding 47 …

## 3. นิยาม Segment "ลูกค้าใหม่" (แผน 1)

### ห้องที่นับเป็นลีดใหม่ (ทุกข้อ)

1. `channel` ∈ Facebook, Instagram, Line, TikTok, WebChat — **ไม่นับ Shopee / Lazada**
2. ลูกค้า (`dir = 'customer'`) มีข้อความในห้องภายใน **30 วัน** ล่าสุด
3. **ยังไม่มี order ที่ระบบรู้จัก:** ห้องไม่ได้ผูก (`dsales_chat_links`) กับเบอร์ที่ `dsales_customer_base.order_count > 0`
4. ห้องไม่มี tag **"ปิดการขาย"** และไม่ติดกติกาตัดลูกค้า CS (`excluded_room_tags` / `excluded_room_tag_prefixes` เดิม)

ห้องออกจาก Segment เองเมื่อข้อใดข้อหนึ่งไม่จริงในรอบสรุปถัดไป (ผูก order ได้, ติด tag ปิดการขาย, ลูกค้าเงียบเกิน 30 วัน)

### นาฬิกา 7 วัน

นับจาก **ข้อความล่าสุดของลูกค้า** (`last_customer_at`, เวลาที่แก้ +7 ชม. แล้วผ่าน `dsales_chat_messages_v`) — ลูกค้าทักใหม่ = เริ่มนับใหม่

| สถานะ (`window`) | Facebook / Instagram | ช่องทางอื่น |
|---|---|---|
| `open` | ผ่านไป < 5 วัน (เหลือ > 2 วัน) | — |
| `urgent` | เหลือ ≤ 2 วัน (ผ่านไป 5–7 วัน) | — |
| `expired` | ผ่านไป > 7 วัน | — |
| `none` | — | ไม่มีกรอบ แสดง "เงียบมา X วัน" |

คำนวณสถานะตอนอ่านใน SQL ที่เดียว (`dsales_new_leads_scoped` ที่ทั้ง list และ counts ใช้) จาก `last_customer_at` + `channel` + เวลาปัจจุบัน ไม่เก็บในตาราง (สถานะเปลี่ยนตามเวลาโดยไม่ต้อง refresh) ฝั่งเว็บแค่จัดรูปข้อความป้าย (`lib/domain/newLeads.ts`) (ค่าคงที่ 7 / 2 วันอยู่ใน `dsales_settings`: `new_lead_window_days`, `new_lead_urgent_days`, `new_lead_max_days` = 30)

### เจ้าของ

- tag `Admin_*` ของห้อง (`iim_sessions.tags`) → สมาชิกตาม `dsales_members.jst_tags` (กติกาเดียวกับ `customer_base.owner_id`)
- ไม่มี tag หรือ tag ไม่ผูกกับใคร → `owner_id = null` → หัวหน้าเห็นเป็นกลุ่ม "ไม่มี tag" เพื่อไปติด tag ใน JST

## 4. ฐานข้อมูล

### แผน 1

- **`dsales.dsales_new_leads`** (ภายใน ไม่มี grant) 1 แถว/ห้อง: `ms_id` pk, `channel`, `page`, `name`, `owner_tag`, `owner_id`, `first_customer_at`, `last_customer_at`, `last_customer_text` (ตัด 200 ตัวอักษร), `post_id` (โพสต์โฆษณาล่าสุดของห้อง ถ้ามี), `ad_title`, `refreshed_at`
- **`dsales_refresh_new_leads()`** (ภายใน) แบบ incremental:
  - อ่านเฉพาะห้องที่มีข้อความใหม่ตั้งแต่รอบก่อน (`dsales_settings.new_leads_refreshed_at`) + ตรวจเงื่อนไขออกของแถวเดิมทั้งหมด (ตารางเล็ก ≤ ~10k แถว)
  - เขียนเฉพาะแถวที่เปลี่ยน (แบบเดียวกับ `dsales_refresh_customer_base`)
  - ถือ advisory lock ของตัวเอง
- **cron `dsales-refresh-new-leads`** ทุก 30 นาที (นาทีที่ 15 / 45 — หลังรอบอัปเดต iim) — รอบต้องเบา: เป้า < 2 วินาที วัดตอน dry run ถ้าเกิน ให้ลดเป็นทุกชั่วโมง
- **RPC (สมาชิก)**
  - `dsales_new_leads_list(p_scope text, p_filters jsonb, p_as uuid default null)` — scope `mine` / `team` (หัวหน้า) / `untagged` (หัวหน้า); filters: `window` (`urgent` / `expired`), `category`, `q` (ชื่อ); เรียงตามเวลาที่เหลือน้อยสุดก่อน (ช่องทางไม่มีกรอบต่อท้าย เรียงเงียบนานสุดก่อน); แบ่งหน้า 50 แถว; คืน `category`, `model` จาก `dsales_ad_posts` (แผน 2 — ก่อนหน้านั้นคืน null)
  - `dsales_new_leads_counts(p_scope text, p_as uuid default null)` — จำนวน ทั้งหมด / urgent / expired สำหรับชิปและตัวเลขบนแท็บ
  - ใช้ `dsales_actor(p_as)` เหมือน `dsales_base_customers` (หัวหน้าดูในมุมมองเซลล์)

### แผน 2

- **`dsales.dsales_product_segments`** (สมาชิกอ่านผ่าน RPC) `id`, `category`, `model` (null = ทั้งหมวด), `sort_order`, `active` — seed หมวดจาก `product_data.category` (เฉพาะหมวดสินค้าจริง ไม่เอา "0", Dummy, บริการ, ขนส่ง …) + รุ่นหลักที่เห็นใน SKU/แคมเปญ (Homie, HugBear, HugBear-Robin Bird, Octopus, Baby Steps 4in1 …) — รายการ seed สุดท้ายให้ผู้ใช้ดูก่อน apply
- **`dsales.dsales_ad_posts`** 1 แถว/โพสต์: `post_id` pk, `ad_title` (ล่าสุด), `first_seen`, `last_seen`, `rooms`, `ad_id` text null, `segment_id` → `dsales_product_segments` null, `source` (`ai` / `manual` / null), `ai_note` (เหตุผลสั้น ๆ), `updated_by`, `updated_at`
  - โพสต์ใหม่ + จำนวนห้อง อัปเดตใน `dsales_refresh_new_leads()` (ไม่แตะ `ad_id` / `segment_id`)
- **RPC**
  - `dsales_ad_posts_list(p_filters jsonb)` (สมาชิก) — กรอง "ยังไม่ระบุ" / หมวด / ค้นชื่อ, เรียงยังไม่ระบุก่อนแล้วห้องมากก่อน
  - `dsales_ad_post_set(p_post_id, p_segment_id, p_ad_id)` (หัวหน้า) — ตั้ง `source = 'manual'`
  - `dsales_product_segments_list()` (สมาชิก), `dsales_product_segment_save(...)` (หัวหน้า: เพิ่ม/แก้ชื่อ/ปิดใช้)
- **AI ระบุครั้งเดียว (ไม่ใช่โค้ดในแอป):** Claude ใน session พัฒนา อ่านต่อโพสต์ = `ad_title` + ข้อความแอดมิน `txt` 3 ข้อความแรก และข้อความลูกค้า 2 ข้อความแรก จากไม่เกิน 8 ห้องของโพสต์นั้น → เลือก `segment_id` จากรายการ หรือเว้นว่างถ้าไม่มั่นใจ → **สรุปผลให้ผู้ใช้ดูก่อน** (จำนวนที่ระบุได้/เว้นว่าง + ตัวอย่าง) → เขียนลง production ด้วย SQL ครั้งเดียวหลังผู้ใช้ตกลง (`source = 'ai'`) เก็บสคริปต์/ผลไว้ใน `tools/ad-posts/` ให้ตรวจย้อนได้

### ความปลอดภัย

ทุก RPC ตามกฎใน `CLAUDE.md` (`security definer`, `search_path`, `dsales_uid()`, revoke/grant) · ตารางใหม่ไม่ grant ให้ `authenticated`/`anon` · `last_customer_text` คืนเฉพาะห้องที่ผู้เรียกเห็นได้ตาม scope

## 5. หน้าเว็บ

### แผน 1: แท็บ "ลูกค้าใหม่" ใน `/mine`

- ด้านบนหน้า `/mine` มีสวิตช์ 2 แท็บ: **ลูกค้าเก่า** (หน้าเดิม `BasePage`) / **ลูกค้าใหม่** (ตัวเลข = จำนวน urgent ของขอบเขตเริ่มต้น: ของฉัน / เซลล์ที่หัวหน้าดูแทน ซ่อนเมื่อ 0) จำแท็บใน URL `?tab=new` (อ่านจาก URL ทุกครั้ง — ลิงก์ `/mine` ในเมนูซ้ายกลับแท็บเก่า; สลับแท็บแก้เฉพาะ `tab` ตัวกรองอื่นใน query คงอยู่) · ข้อความสั้นพอที่ 390px
- component ใหม่ `components/newLeads/NewLeadsPanel.tsx` (ไม่ยัด logic ลง `BasePage`)
- **การ์ด/แถว 1 ลีด:** ชื่อ + ปุ่มคัดลอกชื่อ (`CopyNameButton` เดิม) · ไอคอนช่องทาง (`ChIcon`) + เพจ · ป้ายนับถอยหลัง (`เหลือ N วัน` / 🔴 `เหลือ N ชม.` เมื่อ < 1 วัน / ⚫ `หลุดกรอบ` / `เงียบ N วัน` — ช่องทางไม่มีกรอบที่ทักมาไม่ถึง 24 ชม. แสดง `ทักไม่ถึง 1 วัน`) · ป้ายสินค้า `หมวด › รุ่น` (เพิ่มในแผน 2 — แผน 1 แสดงเฉพาะชื่อโฆษณา) · ชื่อโฆษณา · ข้อความล่าสุดของลูกค้า (1 บรรทัด) + เวลา (เวลาไทย `localStamp`)
- **ชิป:** ทั้งหมด / เร่งด่วน / หลุดกรอบ (ชิป `data-n="0"` ซ่อนตามแบบเดิม) · ตัวกรองหมวดสินค้าและ (หัวหน้า) เซลล์ / "ไม่มี tag" อยู่ใน `FilterSheet`
- เดสก์ท็อปใช้ตาราง markup เดียวกัน (`.cards` บนมือถือ) ตามรูปแบบ `base-cards`
- สี/ป้ายใช้ตัวแปรใน `styles/tokens.css` (เพิ่ม token urgent/expired ถ้ายังไม่มี พร้อมค่า dark)
- โหมด fixture: ข้อมูลตัวอย่างไม่กี่ห้องใน `lib/fixtures` (สร้างแยก ไม่แก้ไฟล์ที่ generate)

### แผน 2: หน้า "โพสต์โฆษณา"

- เมนูตั้งค่า → `/setup/ad-posts` (หน้าสำหรับคอม ไม่ต้อง mobile-first แต่ต้องไม่เลื่อนแนวนอนที่ 390px)
- ตาราง: ชื่อโฆษณา + ลิงก์ `https://www.facebook.com/{post_id}` · ห้อง (ทั้งหมด) · เห็นล่าสุด · หมวด › รุ่น (select) · Ads ID (input) · ป้าย `AI` / `แก้เอง` · บันทึกทีละแถว
- ตัวกรองเริ่มต้น "ยังไม่ระบุ" · เซลล์เห็นอ่านอย่างเดียว
- ส่วนจัดการรายการหมวด › รุ่น (เพิ่ม/เปลี่ยนชื่อ/ปิดใช้) ในหน้าเดียวกัน

## 6. ทดสอบ

- SQL test (ตามลำดับใน `CLAUDE.md`): `34_new_leads.sql` (เงื่อนไขเข้า/ออก, ไม่นับ Shopee/Lazada, ปิดการขาย, CS, owner จาก tag, scope/สิทธิ์, หัวหน้า `p_as`, incremental เขียนเฉพาะแถวที่เปลี่ยน) · `35_ad_posts.sql` (ดึง post_id/ad_title จากข้อความ escape เพี้ยน, set ได้เฉพาะหัวหน้า, refresh ไม่ทับค่าที่ตั้งเอง)
- Vitest: `lib/domain/newLeads.test.ts` (สถานะนาฬิกา ขอบ 5 / 7 วัน, ช่องทางไม่มีกรอบ, ข้อความป้าย, เรียงลำดับ)
- e2e: `/mine?tab=new` ที่ 390 และ 1440 (ภาพ baseline ใหม่) + `mobile-fit` · `/setup/ad-posts` ที่ 1440 + mobile-fit
- วัดเวลา `dsales_refresh_new_leads()` บน production ตอน dry run (เป้า < 2 วินาที)

## 7. ต่อยอดภายหลัง (ไม่อยู่ในงานนี้)

- **AI เขียนข้อความ personalize ให้ลีดใหม่** (ผู้ใช้ถาม 2026-12-04): บริบท = หมวด › รุ่น ของโพสต์ + ชื่อโฆษณา + ข้อความล่าสุดของลูกค้า/แอดมินในห้อง + เวลาที่เหลือในกรอบ 7 วัน → AI ร่าง ให้เซลล์ตรวจแก้ก่อนส่ง (ผ่าน worker JST เดิม) · ใช้โครงเดียวกับปุ่ม "วิเคราะห์สถานะ (AI)" (`/api/ai/lead-status`, Claude Haiku, `ANTHROPIC_API_KEY`) และแผน "AI เขียนข้อความจาก Action Context" ของ RFM · มีค่าใช้จ่ายต่อข้อความ จึงให้กดสร้างทีละลีด/ทีละชุด ไม่รันอัตโนมัติ

## 8. ข้อจำกัดที่รู้แล้ว

- **ความสดของข้อมูล:** ตัวอัปเดต iim (bbps-crm) รันทุก 30 นาทีแต่ข้ามบางรอบ และดึงได้ ≤ 200 ห้อง/รอบ ช่วงแอดมินส่งข้อความหาลูกค้าทีละมาก ๆ บางห้องอาจตกหล่นจนลูกค้าทักใหม่ — นาฬิกาอาจช้ากว่าจริงได้สูงสุด ~1–2 ชม.
- **ลูกค้าที่ซื้อแล้วแต่ผูกห้องกับเบอร์ไม่ได้** ยังโผล่เป็นลูกค้าใหม่ จนกว่าแอดมินติด tag "ปิดการขาย"
- **ห้องที่มีเฉพาะใน `dsales_jst_rooms`** (ผูกด้วย buyer ID, ไม่มีใน `iim_sessions`) ไม่มีข้อความ/tag → ไม่เข้า Segment นี้ (ส่วนใหญ่เป็นลูกค้าที่มี order อยู่แล้ว จึงไม่กระทบมาก)
- Product Segment แม่นเท่าที่คำตอบแอดมินในห้องบอกได้ โพสต์ที่ AI เว้นว่างรอหัวหน้าเติม
