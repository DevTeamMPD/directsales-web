# หน้า Template ข้อความ + จัดหน้าตั้งค่าเป็นแท็บ — Design

วันที่ 2026-12-14 · branch `feat/templates-page` (จาก `main` 9bd529b) · แบบหน้าจอ: Design canvas https://claude.ai/artifact/FLUTBn9xxwk7wXpcQm8w5C (ผู้ใช้อนุมัติ 2026-12-14 "ใช้ได้ เขียน spec")

## 1. ที่มา

- หน้า `/setup` มีการ์ด 5 ใบเรียงยาว (ทีมเซลล์, แคมเปญ, ผูก tag JST, Template ข้อความ, Worker ส่งข้อความ) ผู้ใช้บอกว่า "รกมาก"
- ต่อไป template จะจัดตามหมวดสินค้าหรือสิ่งที่ลูกค้าสนใจ (plan 2) จึงควรมีหน้าของตัวเอง
- ผู้ใช้ขอเพิ่ม 2026-12-14: "หน้าตั้งค่าเดิมฝากปรับให้ดูง่ายด้วย"

## 2. เป้าหมาย / ไม่ใช่เป้าหมาย

**ทำในงานนี้**
1. หน้าใหม่ `/templates` (หัวหน้าเท่านั้น) แทนการ์ด Template บนหน้าตั้งค่า
2. template ระบุได้ว่า "ใช้กับ" ลูกค้าเก่า (Direct Sale) / ลูกค้าใหม่ (แชตโฆษณา) และ popup ส่งข้อความแสดงเฉพาะ template ที่ตรงกลุ่ม
3. หน้า `/setup` เป็นแท็บ: ทีมเซลล์ + tag JST · แคมเปญ · Worker ส่งข้อความ และจัด Worker ให้อ่านง่ายขึ้น

**ไม่ทำ (plan 2 หรือภายหลัง)**
- ผูก template กับหมวดสินค้า (`dsales_product_segments` ยังไม่มี), จัดกลุ่มรายการตามหมวด, ตัวกรองหมวดสินค้า, เรียง template ตามสิ่งที่ห้องสนใจใน popup ส่ง — **ไม่ใส่ป้าย/ช่องว่าง "plan 2" ในแอป** (มีแค่ในแบบ)
- แท็บ "โพสต์โฆษณา" (`/setup/ad-posts` ของ plan 2)
- AI ร่างข้อความ
- ไม่เปลี่ยนการทำงานของ RPC ทีม/tag/แคมเปญ/worker (ย้ายหน้าตาอย่างเดียว)

## 3. ฐานข้อมูล

Migration `supabase/migrations/20261214100000_dsales_template_audience.sql` (schema `dsales` เท่านั้น, ขึ้นต้น `set local lock_timeout = '3s'`)

- `dsales_templates.audience text[] not null default '{customer,new_lead}'`
  - check: ไม่ว่าง และทุกค่าอยู่ใน `customer` / `new_lead` (ไม่ซ้ำ)
  - template เดิม 5 อันได้ทั้ง 2 กลุ่ม = **popup ส่งทุกที่เห็นเหมือนเดิม** หัวหน้าค่อยไปแก้เอง
- `dsales_template_json` คืน `audience` เพิ่ม
- `dsales_templates_list(p_brand text default null, p_audience text default null)` — `p_audience` null = ทุกกลุ่ม, อื่น = `p_audience = any(audience)`; ค่าที่ไม่รู้จัก → `invalid_audience` · เซลล์ยังเห็นเฉพาะ `active` ตามเดิม
- `dsales_template_save(p_id, p_brand, p_name, p_body, p_active, p_audience text[] default null)` — drop ตัว 5 อาร์กิวเมนต์แล้วสร้างใหม่ (กัน overload กำกวม) · `p_audience` null: สร้างใหม่ = ทั้ง 2 กลุ่ม, แก้ = คงค่าเดิม · ค่าไม่ถูก → `invalid_template`
- RPC ใหม่ `dsales_template_usage()` (หัวหน้าเท่านั้น → `forbidden`) คืน `[{template_id, batches, last_used_at}]` จาก `dsales_outreach_batches` (ทุก `kind`) group by `template_id`
- ทุกตัว `security definer`, `set search_path = dsales, public`, เรียก `dsales_uid()`, revoke public/anon, grant authenticated · ไม่ grant ตาราง
- **audience เป็นตัวกรองของเว็บเท่านั้น** RPC ส่ง (`dsales_enqueue_outreach`, `dsales_new_lead_send`) ไม่ตรวจ audience (ยังตรวจ `wrong_brand` เหมือนเดิม)
- test `supabase/tests/37_template_audience.sql`: ค่าเริ่ม, check, list กรอง audience/เซลล์เห็นเฉพาะ active, save null คงค่าเดิม, usage นับชุด + เซลล์เรียกได้ `forbidden`, สิทธิ์ execute

## 4. หน้า `/templates`

- route `app/(app)/templates/page.tsx` หัวหน้าเท่านั้น (ไม่ใช่หัวหน้า → `/leads` แบบ `/setup`) · เมนูซ้ายกลุ่ม Tool: "ตั้งค่า", "Template ข้อความ" (`lib/nav.ts`, `RouteKey` ใหม่ `templates`) · component ใน `components/templates/`
- **หัวหน้า:** ชื่อ "Template ข้อความ" + คำอธิบาย "ข้อความสำเร็จรูปที่ใช้ส่งผ่าน JST · เซลล์เห็นเฉพาะ template ที่เปิดใช้" · ปุ่มแบรนด์ ทั้งหมด / Bebeplay / Hosttail พร้อมจำนวน (เริ่มต้นตามแบรนด์ใหญ่ใน topbar เหมือนการ์ดเดิม) · ปุ่ม "+ สร้าง template"
- **รายการ (ซ้าย):**
  - ค้นชื่อหรือข้อความ (ฝั่งเว็บ), ชิป ทั้งหมด / ลูกค้าเก่า / ลูกค้าใหม่, เลือกสถานะ เปิด + ปิดใช้ / เปิดใช้ / ปิดใช้
  - การ์ดละ 1 template: ชื่อ, ป้ายแบรนด์, ป้ายกลุ่ม (ลูกค้าเก่า / ลูกค้าใหม่), ข้อความบรรทัดเดียว (ตัดด้วย …), "ใช้ส่งแล้ว N ชุด" (ไม่เคย = "ยังไม่เคยใช้ส่ง"), ป้าย เปิดใช้ / ปิดใช้
  - การ์ดที่กำลังแก้มีกรอบสีหลัก · เรียงตามแบรนด์ แล้วชื่อ (ลำดับเดียวกับ `dsales_templates_list`)
  - รายการเรียงเป็นแถวเดียว ยังไม่มีหัวกลุ่ม (หัวกลุ่มตามหมวดมากับ plan 2)
  - ไม่มีผลตามตัวกรอง → "ไม่มี template ที่ตรงกับตัวกรอง"; ไม่มีเลย → "ยังไม่มี template ของ {แบรนด์}"
- **แผงแก้ไข (ขวา):** หัวเป็น "สร้าง template ใหม่" หรือ "แก้ไข template" + "แก้ล่าสุด {วันที่}"
  - ชื่อ · แบรนด์ (ปุ่ม 2 ตัว) · ใช้กับ (ช่องติ๊ก ลูกค้าเก่า / ลูกค้าใหม่ ต้องเลือกอย่างน้อย 1: "เลือกอย่างน้อย 1 กลุ่ม")
  - ข้อความ: ปุ่มแทรกตัวแปร `{ชื่อ}` `{สินค้าล่าสุด}` `{ร้าน}` `{โฆษณา}` แทรกที่ตำแหน่ง cursor · `{โฆษณา}` มีคำบอก "ลูกค้าใหม่เท่านั้น" · ตัวนับ `N / 2000` (ชื่อ ≤ 100 ตามเดิม)
  - ตัวอย่าง: สลับ ลูกค้าเก่า / ลูกค้าใหม่ — ลูกค้าเก่าใช้ `SAMPLE_VALUES` แต่ `{โฆษณา}` = ว่าง, ลูกค้าใหม่ `{สินค้าล่าสุด}` = ว่าง · ตัวแปรที่ไม่รู้จักเตือนแบบเดิม ("ไม่รู้จักตัวแปร … — จะส่งตามที่พิมพ์") · ปุ่มสลับแสดงเฉพาะกลุ่มที่ติ๊กไว้
  - "ถูกใช้ที่ไหนบ้าง": "ส่งเป็นชุดแล้ว N ชุด" + กลุ่ม RFM ที่ใช้ template นี้เป็นค่าเริ่มต้น (อ่านจาก `state.rfmConfig` `template_bebeplay` / `template_hosttail`) หรือ "ยังไม่ได้เป็นค่าเริ่มต้นของกลุ่ม RFM ใด" + ลิงก์ `/rfm` · แสดงเฉพาะตอนแก้ (ไม่ใช่ตอนสร้าง)
  - ท้ายแผง: สวิตช์ "เปิดใช้งาน", ยกเลิก, บันทึก template ("กำลังบันทึก…" ระหว่างบันทึก, กันกดซ้ำด้วย `once`)
  - เปลี่ยนไปการ์ดอื่น / กดสร้างใหม่ ระหว่างที่แก้ยังไม่บันทึก → แถบเตือนในแผง "มีการแก้ไขที่ยังไม่บันทึก" ปุ่ม ทิ้งการแก้ไข / กลับไปแก้ (ไม่ใช้ `window.confirm`)
  - ปุ่ม ปิดใช้ / เปิดใช้ แยกบนการ์ดเดิมไม่มีแล้ว — ใช้สวิตช์ในแผงแล้วบันทึก
- **มือถือ (≤ 760px):** รายการเต็มความกว้าง แตะการ์ด / สร้าง = แผงแก้ไขเปิดเป็น bottom sheet (แบบ popup เดิม) · ต้องผ่าน `e2e/mobile-fit.spec.ts` (เพิ่ม `/templates`) แต่ไม่ใช่หน้าที่ต้องออกแบบมือถือก่อน (หัวหน้าใช้บนคอม)
- คง id เดิมเท่าที่ทำได้: `#tpl-name` `#tpl-body` `#tpl-active` `#tpl-preview` `#tpl-save` `#tpl-cancel` `[data-tpl]` · ใหม่ `[data-tpl-brand]` (ปุ่มแบรนด์ในแผง), `[data-tpl-aud]`, `[data-tpl-var]`, `#tpl-usage`
- โหมด fixture: `outreachDemo.templates` มี `audience` + ข้อมูลการใช้ตัวอย่าง · บันทึก = toast `FIXTURE_NO_WRITE` ตามเดิม
- logic ที่ทดสอบได้อยู่ใน `lib/domain/templates.ts` (+ test): กรองรายการ, นับต่อแบรนด์, แทรกตัวแปรที่ cursor, ค่าตัวอย่างตามกลุ่ม, กลุ่ม RFM ที่ใช้ template, ตรวจฟอร์ม (`validateTemplate` เดิม + audience)

## 5. popup ส่งข้อความ

- `SendOutreachModal` (Direct Sale, `/mine` ลูกค้าเก่า, `/pool`, `/rfm`) แสดงเฉพาะ template ที่ `audience` มี `customer`
- `NewLeadSendModal` (แท็บลูกค้าใหม่) แสดงเฉพาะที่มี `new_lead`
- กรองฝั่งเว็บด้วย `activeTemplates(ts, brand, audience)` (เพิ่มอาร์กิวเมนต์) และส่ง `p_audience` ตอนโหลด
- ไม่มี template ของกลุ่มนั้น = ข้อความเดิม "ไม่มี template" (ลูกค้าใหม่ยังพิมพ์เองได้)

## 6. หน้า `/setup` เป็นแท็บ

- แท็บ `?tab=team` (ค่าเริ่ม) / `campaigns` / `worker` เปลี่ยนแท็บแล้ว URL เปลี่ยนตาม (แบบ `/mine?tab=new`) · `role="tablist"` / `tab` / `tabpanel`
- ชื่อแท็บ: เดสก์ท็อป "ทีมเซลล์ + tag JST" / "แคมเปญ" / "Worker ส่งข้อความ" · มือถือ "ทีม" / "แคมเปญ" / "Worker" (`.lbl-long` / `.lbl-short`) แถวเดียว
- บรรทัดแจ้งเหนือแท็บ: "Template ข้อความ ย้ายไปอยู่เมนู Tool › Template ข้อความ แล้ว" + ลิงก์ "ไปที่ Template →" (เอาออกได้ในรอบถัดไป)
- **แท็บทีมเซลล์ + tag JST** (รวมการ์ดทีมกับผูก tag)
  - แถวละเซลล์: ชื่อ + อีเมล, บทบาท, ป้ายปิดใช้งาน, ชิป tag ที่ผูกไว้ (ไม่มี = "ไม่มี tag"), จำนวนลีด, ปุ่ม "แก้ tag", ปุ่ม ปิด/เปิดใช้งาน (กติกาเดิม `activeToggle`)
  - "แก้ tag" = แถวนั้นขยายเป็นชิปเลือก tag (กติกาเดิม `tagChoices`: tag ของคนอื่นกดไม่ได้ + title "เป็นของ …") + บันทึก tag / ยกเลิก · แก้ได้ทีละแถว · บันทึกด้วย `dsales_set_member_tags` เดิม + toast เดิม
  - ฟอร์มเพิ่มเซลล์ (อีเมล + บทบาท) และคำอธิบายเดิมอยู่ท้ายการ์ด
  - โหลด tag จาก JST ไม่ได้ = ข้อความเดิมในการ์ด ทีมยังใช้ได้
- **แท็บแคมเปญ:** การ์ดเดิมไม่เปลี่ยน (ข้อความ/ปุ่มเทียบ prototype ต่อ)
- **แท็บ Worker ส่งข้อความ** (ข้อมูล/RPC เดิมทั้งหมด จัดใหม่ตามแบบ)
  1. แถบเตือนเมื่อโหมดทดสอบเปิด: "โหมดทดสอบเปิดอยู่ · ข้อความทุกอันส่งไปห้องทดสอบ {ห้องแรก} ยังไม่ถึงลูกค้าจริง" + ลิงก์ลงไปส่วนโหมดทดสอบ (ไม่มีห้องทดสอบ = "ยังไม่ได้เลือกห้องทดสอบ — จะไม่ส่งข้อความใด ๆ")
  2. ตัวเลข 4 ช่อง: คิวรอ · กำลังส่ง · ส่งชั่วโมงนี้ · LINE เดือนนี้ / เพดาน ("ไม่จำกัด" เมื่อ 0)
  3. "เครื่องที่ส่งข้อความ": การ์ดต่อ worker — จุดสี, worker id, ตัวหลัก/ตัวสำรอง, ป้ายสถานะ (`workerBadge`), ล่าสุด / JST / ส่งชั่วโมงนี้ / คิวรอ เป็นตาราง 4 ช่องเล็ก, คำแนะนำ (`badge.hint`) และ error ล่าสุดอยู่ใน `<details>` "มี error ล่าสุด" (เปิดเองเมื่อ worker ออฟไลน์), ข้อความ "กำลังรับงานแทนตัวหลัก" / "รอรอบถัดไป…", ปุ่ม ตั้งเป็นตัวหลัก (ยืนยัน 2 จังหวะแบบเดิม) / เริ่มใหม่
  4. "ตั้งค่าการส่ง": ระยะห่าง (วินาที) + เพดาน LINE ต่อเดือน (0 = ไม่จำกัด) แถวเดียว · กล่องโหมดทดสอบ: สวิตช์ + คำอธิบาย, ชิปห้องทดสอบ (กดเอาออก), ค้นห้อง + ผลค้นหา (เพิ่ม/เอาออก) · ท้ายการ์ด "ยังไม่ได้บันทึก" เมื่อฟอร์มต่างจากค่าที่โหลด + ปุ่ม บันทึกการตั้งค่า
  - คง id เดิม: `#wk-panel` (ครอบแท็บ) `#wk-interval` `#wk-cap` `#wk-test` `#wk-rooms` `#wk-room-search` `#wk-room-q` `#wk-room-results` `#wk-save` `[data-worker]` `[data-act]`

## 7. ทดสอบ

- SQL: `37_template_audience.sql` (ข้อ 3) + รันซ้ำ regression ที่เกี่ยวกับ template / ส่ง: `08b`–`08g`, `18`, `23`, `36` (ทีละไฟล์)
- unit: `lib/domain/templates.test.ts`, `activeTemplates` ใหม่, `lib/api/rpc.test.ts` (อาร์กิวเมนต์ `p_audience`)
- e2e:
  - `e2e/templates.spec.ts` ใหม่ (1440 + 390): รายการ/ตัวกรอง/ค้นหา, จำนวนต่อแบรนด์, สร้าง (ตรวจชื่อ/กลุ่ม), แทรกตัวแปร, ตัวอย่างลูกค้าเก่า/ใหม่, ถูกใช้ที่ไหน, เตือนยังไม่บันทึก, bottom sheet บนมือถือ
  - `e2e/outreach.spec.ts`: ย้ายเทสต์การ์ด Template ไป `/templates`, เทสต์ Worker ไป `/setup?tab=worker` · popup Direct Sale ไม่เห็น template ที่เป็นลูกค้าใหม่อย่างเดียว
  - `e2e/new-leads.spec.ts`: popup ลูกค้าใหม่ไม่เห็น template ลูกค้าเก่าอย่างเดียว
  - `e2e/visual-parity.spec.ts`: **เลิกเทียบรายการทีมกับ prototype** (แถวมีชิป tag แล้ว) · ยังเทียบการ์ดแคมเปญ (เปิด `?tab=campaigns`) · หัวการ์ดตรวจตามแท็บใหม่ · baseline `setup-*.png` สร้างใหม่ + `templates-*.png` ใหม่ (ตรวจภาพด้วยตาก่อน commit)
  - `e2e/mobile-fit.spec.ts`: เพิ่ม `/templates`, `/setup?tab=worker`
- `npm run typecheck` / `lint` / `test` / `build` / `check:fixtures` ผ่าน

## 8. ลำดับงาน (ต่อ PR)

1. Migration + SQL test (dry run → ถามผู้ใช้ก่อน apply production)
2. `lib/domain/templates.ts` + rpc + fixture
3. หน้า `/templates` + เมนู
4. popup ส่งข้อความกรอง audience
5. `/setup` แท็บ + Worker ใหม่ + ทีม/tag รวมกัน
6. e2e + baseline + เอกสาร (`CLAUDE.md`, `docs/DATABASE.md`)

push / merge / apply production ถามผู้ใช้ก่อนทุกครั้ง
