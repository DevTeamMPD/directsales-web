# P3 CDP Sync & Persona — Design (R&D)

สถานะ: **R&D (2026-12-18)** · ผู้ใช้ตอบข้อ 9 แล้ว 2026-12-21 (ดูท้ายไฟล์) · แผน 3.1 `docs/superpowers/plans/2026-12-21-p3-plan-3-1-persona-card.md`

**ตำแหน่งในโรดแมป:** P3 "CDP Sync & Persona" = Persona ลูกค้า, Segment CDP → แคมเปญ, คำแนะนำการขาย (R&D Sprint 12 · สร้าง Sprint 13) · ทำคู่กับ P2 (`docs/superpowers/plans/2026-12-17-p2-ai-sales-assistant.md` ยังไม่เริ่ม) · Notion #41 "ร่างด้วย persona CDP" อยู่ท้ายสุดของ P3 เพราะต้องใช้ `/api/ai/draft` ของ P2

**หลักเดิมของ Direct Sale:** เครื่องมือช่วยเซลล์ ไม่ใช่บอท · AI/ระบบชี้เป้า เซลล์ตัดสินใจและกดส่งเอง · ข้อมูลของ Direct Sale อยู่ใน `dsales` เท่านั้น **อ่าน `cdp` / `public` ได้อย่างเดียวผ่าน function `security definer` ใน `dsales`** ห้ามแก้ schema อื่น

---

## 1. ข้อมูลจริง ณ 2026-12-18 (ตรวจด้วย SQL อ่านอย่างเดียว)

| แหล่ง | สิ่งที่มี | ปริมาณ / ความสด |
|---|---|---|
| `cdp.members` (ระบบสมาชิก/สะสมแต้ม LINE) | ชื่อ เบอร์ เพศ วันเกิด จังหวัด (`member_brands.profile.province_code`) | 3,514 คน (ไม่นับ test/ลบ/รวม) · **ตรงกับเบอร์ใน `dsales_customer_base` 3,314 คน = 17% ของ 19,448** |
| `cdp.bebeplay_children` | ชื่อเล่น วันเกิด/กำหนดคลอด (`is_due_date`) เพศ ของลูก | 493 คน (กำหนดคลอด 49) · ลูกค้าในฐานที่มีข้อมูลลูก **387 คน** |
| `cdp.hosttail_pets` | สัตว์เลี้ยง ชนิด สายพันธุ์ น้ำหนัก วันเกิด | 159 ตัว (สุนัข 95 แมว 60) |
| `cdp.member_brands` | สมัครแบรนด์ไหน, tier, ติดตาม LINE OA | 3,547 แถว |
| `cdp.warranties` | ลงทะเบียนรับประกัน (SKU, วันซื้อ, หมดประกัน) | 1,702 |
| `cdp.consents` / `member_consents_current` | ความยินยอมรายประเภท | 32k แถว |
| `cdp.segments` | Segment ที่ทีม MKT สร้าง (`rules` jsonb + `match`) | 86 (bebeplay ทั้งหมด) ส่วนใหญ่เป็นอายุลูกรายเดือน (`child_age_months`) + "ลูกค้าที่ซื้อคอก Homie / Hugbear" · field ที่ใช้: `child_age_months`, `joined_days`, `member`, `product` |
| `cdp.segment_member_ids(p_brand, p_rules, p_match)` | คืน member_id ตามกติกา (security definer, stable) | ใช้ซ้ำได้ — **ไม่ต้องเขียนตัวแปลกติกาใหม่** |
| `cdp.segment_features(p_brand [, p_member])` | ฟีเจอร์ต่อสมาชิก: เพศ เดือนเกิด อายุลูก (`child_months[]`) ตั้งครรภ์ (`expecting`) LINE follow consent ยอดซื้อ | ใช้เป็นแหล่ง persona หลักได้ |
| `public.customer_360_dashboard` | `next_best_action`, `churn_risk`, `purchase_probability_score`, `draft_message` | 2,325 แถวมี NBA แต่ **คำนวณล่าสุด 2026-11-08 (ค้าง 40 วัน)** · `customer_360.ltv_computed_at` ค้างตั้งแต่ 2026-07-05 |

**ข้อสรุป R&D**
1. ข้อมูล persona ที่ "ใช้ขายได้จริง" มีน้อยแต่คุณภาพสูง: **อายุลูก / กำหนดคลอด** (Bebeplay) และ **สัตว์เลี้ยง** (Hosttail) — ตรงกับสินค้าตามช่วงวัย (คอก → รถเข็น → เก้าอี้ → ที่กั้นเตียง) เหมาะกับการชี้ "ถึงเวลาเสนอสินค้าชิ้นถัดไป"
2. ครอบคลุมแค่ ~17% ของฐาน → Persona ต้องเป็น **ข้อมูลเสริม** ไม่ใช่ตัวกรองหลัก และ UI ต้องแสดงชัดว่า "ไม่มีข้อมูล CDP" ไม่ใช่ว่างเฉย ๆ
3. **ไม่ใช้ `customer_360_dashboard` (NBA/draft_message)** ในเฟสนี้ เพราะค้าง 40 วันและไม่รู้ที่มาของโมเดล — ทำคำแนะนำเองจากกติกาที่ตรวจได้ (ข้อ 5)
4. ไม่ต้อง "ซิงก์" ข้อมูลข้ามระบบจริง — อยู่ใน DB เดียวกันแล้ว งาน "Sync" = สรุปเก็บลงตารางภายใน `dsales` ตามรอบ (เหมือน `dsales_customer_base`) เพื่อไม่ให้หน้าเว็บ join ข้าม schema ทุกครั้ง

## 2. ขอบเขต

**ทำ**
- A. **Persona ต่อเบอร์** สรุปจาก CDP ลงตาราง `dsales_personas` (ภายใน)
- B. **แสดง Persona** ในป๊อปอัปลูกค้า + ป้ายย่อในตาราง `/leads`, `/mine`, `/pool`
- C. **Segment CDP → แคมเปญ**: เลือก Segment ของ CDP เป็นเงื่อนไขกลุ่มลูกค้าของแคมเปญ (ใช้ `cdp.segment_member_ids`)
- D. **คำแนะนำการขายแบบกติกา** ("ลูกอายุ 5 เดือน → เสนอเก้าอี้กินข้าว") แสดงในป๊อปอัป
- E. (หลัง P2) ส่ง persona เข้า context ของ `/api/ai/draft` — Notion #41

**ไม่ทำ**
- เขียนกลับไป `cdp` (แต้ม, segment, consent) — อ่านอย่างเดียว
- โมเดล ML / คะแนนโอกาสซื้อ
- สร้าง/แก้ Segment ของ CDP จากหน้า Direct Sale (ทำใน CDP)
- ใช้ `customer_360_dashboard`

## 3. Data model (`dsales`)

```sql
-- ภายใน ไม่มี grant
create table dsales.dsales_personas (
  phone_normalized text primary key,       -- ตรงกับ dsales_customer_base
  member_id uuid not null,                 -- cdp.members.id
  brands text[] not null,                  -- สมัครแบรนด์ไหน (member_brands)
  gender text, birth_month int, province_code text,
  children jsonb not null default '[]',    -- [{months, gender, due:boolean}] ไม่เก็บชื่อเล่น/วันเกิดเต็ม
  pets jsonb not null default '[]',        -- [{species, breed, age_months}]
  warranties jsonb not null default '[]',  -- [{sku, product, purchased_on, expires_on}] ≤ 10
  line_follow boolean, consent_line boolean,
  tier text,
  refreshed_at timestamptz not null default now()
);
```

- คีย์จับคู่: เบอร์ 9 ตัวท้าย (`right(phone,9)`) แบบเดียวกับที่ตรวจในข้อ 1 · เบอร์ซ้ำหลายสมาชิก → เลือกสมาชิกที่อัปเดตล่าสุด (ตรวจจำนวนซ้ำตอนทำแผน)
- **อายุคำนวณตอนอ่าน** จากวันเกิดที่เก็บเป็นเดือน — เก็บ `birth_ym` (YYYY-MM) แทน months ในตารางจริง เพื่อไม่ต้อง refresh ทุกวัน (คำนวณ months ใน `dsales_persona_json`)
- **ความเป็นส่วนตัว:** ไม่เก็บชื่อเล่นลูก วันเกิดเต็ม ที่อยู่ อีเมล — เก็บแค่ที่ใช้ขาย
- `dsales_refresh_personas()` (ภายใน) เขียนเฉพาะแถวที่เปลี่ยน + advisory lock · ต่อท้าย cron `dsales-refresh-customer-base` (3 รอบ/วัน) **ไม่เพิ่ม job ใหม่** · ข้อมูล CDP ~3.5k แถว คาดว่า < 1 วินาที (วัดตอนทำแผน)

## 4. RPC

| RPC | ผู้เรียก | คืน |
|---|---|---|
| `dsales_persona(p_phone)` | สมาชิก (เซลล์ = เบอร์ของลีด/ฐานที่ตัวเองเห็นได้ ตามกติกาเดียวกับ `dsales_customer_rooms`; หัวหน้า = ทุกเบอร์) | persona json + `suggestions[]` (ข้อ 5) หรือ null |
| `dsales_lead_json` / `dsales_base_customers` | เดิม | เพิ่ม `persona` ย่อ: `{kids:[months], expecting, pets:[species]}` สำหรับป้ายในตาราง |
| `dsales_cdp_segments_list(p_brand)` | สมาชิก | id, name, folder, จำนวนสมาชิก (`segment_counts`) |
| `dsales_base_customers` p_filters `cdp_segment` | สมาชิก | กรองเบอร์ที่อยู่ใน `cdp.segment_member_ids(...)` join `dsales_personas.member_id` |

- ทุกตัว: `security definer`, `set search_path = dsales, public`, `dsales_uid()`, revoke public/anon, grant authenticated
- การเรียก `cdp.segment_member_ids` จาก `dsales` ต้องตรวจว่า owner ของ function `dsales` มีสิทธิ์ execute ในสคีมา `cdp` (ถ้าไม่มี → **ถามผู้ใช้ก่อน grant** เพราะเป็นการแตะสิทธิ์ของ schema อื่น; ทางเลือก: อ่าน `cdp.segments.rules` แล้วแปลเองเฉพาะ field ที่ใช้จริง 4 ตัว)

## 5. คำแนะนำการขาย (กติกา)

ตาราง `dsales_persona_rules` (ภายใน, หัวหน้าแก้ผ่าน RPC ภายหลัง — เฟสแรก seed ใน migration):

| เงื่อนไข | ตัวอย่างคำแนะนำ |
|---|---|
| ลูกอายุ (เดือน) อยู่ในช่วง + ยังไม่เคยซื้อหมวด X | "ลูก 5 เดือน — ใกล้ถึงวัยนั่งกินข้าว เสนอเก้าอี้ Puppy" |
| กำหนดคลอดภายใน N วัน | "คุณแม่ใกล้คลอด — เสนอเปล/คอก" |
| ประกันใกล้หมด (≤ 30 วัน) | "ประกัน LittleWall หมด 12 ม.ค. — โทรเช็กการใช้งาน" |
| มีสัตว์เลี้ยงชนิด X (Hosttail) | "มีแมว 2 ตัว — เสนอสินค้าแมว" |

- หมวด/รุ่นสินค้าใช้ `dsales_product_segments` (แผน 2 ลูกค้าใหม่) ร่วมกัน — "เคยซื้อหมวด" ตรวจจาก `lendi_purchase_lines`
- คำแนะนำเป็นข้อความกติกา ไม่ใช่ AI (ตรวจได้ ไม่มีค่าใช้จ่าย) · AI ใช้ตอนร่างข้อความใน P2 เท่านั้น
- ช่วงอายุต่อหมวดสินค้า **ต้องให้ทีมขาย/MKT ยืนยัน** (ข้อ 9)

## 6. หน้าเว็บ

- **ป๊อปอัปลูกค้า (`CustomerModal`)**: การ์ด "ข้อมูลจาก CDP" — ลูก (อายุ เพศ / กำหนดคลอด), สัตว์เลี้ยง, สมาชิกแบรนด์/tier, ติดตาม LINE, ประกัน, รายการคำแนะนำ · ไม่มีข้อมูล = "ลูกค้ายังไม่ได้สมัครสมาชิก CDP"
- **ป้ายในตาราง**: ชิปเล็ก "👶 5 ด." / "🤰" / "🐱" ข้างชื่อ (บนมือถืออยู่ใต้ชื่อในการ์ด) — สี token ใหม่ `--persona-*` พร้อม dark mode
- **ตัวกรอง**: `/mine` `/pool` เพิ่มตัวกรอง "Segment CDP" ในแผ่นตัวกรอง · หน้าแคมเปญ: เงื่อนไขกลุ่มลูกค้าเพิ่ม "Segment CDP" (`criteriaFilters` → `cdp_segment`)
- ไม่มีหน้าใหม่ในเฟสแรก

## 7. แบ่งแผนลงมือทำ

1. **แผน 3.1** — `dsales_personas` + refresh + `dsales_persona` + การ์ดในป๊อปอัป (ยังไม่มีคำแนะนำ)
2. **แผน 3.2** — ป้ายในตาราง + ตัวกรอง/แคมเปญด้วย Segment CDP
3. **แผน 3.3** — กติกาคำแนะนำ (`dsales_persona_rules`) + แสดงในป๊อปอัป
4. **แผน 3.4** (หลัง P2 Task ร่างข้อความ) — ส่ง persona + คำแนะนำเข้า `dsales_ai_draft_context` (#41)

แต่ละแผนตามขั้นตอน migration/SQL test ใน `CLAUDE.md` · test ใหม่เริ่มเลข `41_`

## 8. ความเสี่ยง

- ครอบคลุม 17% — ถ้าทีมคาดหวัง persona ทุกคนจะผิดหวัง → บอกในหน้าเว็บ + ใน Dashboard แสดงสัดส่วนที่มีข้อมูล
- CDP เปลี่ยนโครงตาราง (เป็นระบบของทีมอื่น) → refresh ล้ม = ข้อมูลค้าง ไม่ใช่หน้าเว็บพัง (อ่านจากตาราง `dsales` เสมอ)
- PDPA: ใช้ข้อมูลลูกเพื่อเสนอขาย — ต้องตรวจว่า consent ประเภทไหนครอบ (ข้อ 9)

## 9. คำถามที่ต้องให้ผู้ใช้ตอบก่อนเขียนแผน

1. **Consent**: ใช้ persona เฉพาะสมาชิกที่ให้ consent ประเภทใด (`cdp.consents.consent_type`) หรือใช้ทุกคน?
2. **สิทธิ์ข้าม schema**: ยอมให้ grant execute `cdp.segment_member_ids` ให้ owner ของ `dsales` ไหม หรือให้ `dsales` แปลกติกาเอง?
3. **ช่วงอายุ → สินค้า**: ใครเป็นคนให้ตาราง "ลูกอายุเท่าไรเสนออะไร" (ทีมขาย / MKT)?
4. **Hosttail**: ทีม Direct Sale ขาย Hosttail ด้วยไหม (ถ้าไม่ ตัดสัตว์เลี้ยงออก)
5. **`customer_360_dashboard`**: ยืนยันว่าไม่ใช้ NBA/churn เดิม (ค้างตั้งแต่ 2026-11-08)

**คำตอบผู้ใช้ (2026-12-21):** (1) ใช้กับทุกสมาชิก CDP ไม่กรอง consent (เซลล์ดูภายในเท่านั้น) · (2) dsales แปลกติกา Segment เอง ไม่ grant สิทธิ์ใน `cdp` · (4) ขาย Hosttail ด้วย เก็บข้อมูลสัตว์เลี้ยง · เริ่มแผน 3.1 · ข้อ 3 (ตารางอายุ → สินค้า) และ 5 ยังรอ — ไม่บล็อกแผน 3.1
**ปรับจาก spec ตอนทำแผน 3.1:** จับคู่เบอร์ด้วย `dsales_norm_phone(members.phone) = phone_normalized` (ตรง 3,316 เบอร์, ไม่มีเบอร์ซ้ำ) แทน 9 ตัวท้าย · เก็บวันเกิดลูก/สัตว์เป็นวันที่ในตารางภายใน แต่ RPC คืนแค่อายุ (เดือน) / วันถึงกำหนดคลอด · `dsales_persona` สิทธิ์เหมือน `dsales_rooms_for_phones` (เซลล์ = ลีดของตัวเอง)
