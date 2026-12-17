# ลูกค้าใหม่ (แผน 2.5): รุ่น → สินค้า → SKU → รายละเอียด Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** รุ่นใน `dsales_product_segments` (หมวด › รุ่น จากแผน 2) ผูกกับสินค้าจริงได้ → รู้ SKU ทุกสี/ไซซ์, ราคา, สต็อก, รูป, ลิงก์หน้าสินค้า และ description ของรุ่นที่ลูกค้าสนใจจากโฆษณา · เซลล์เห็น "การ์ดสินค้า" ในประวัติห้องลูกค้าใหม่และคัดลอกลิงก์ไปวางในแชตได้ · ข้อมูลชุดนี้เป็นฐานของแผน P2-AI (AI ร่างข้อความ + วิเคราะห์ ตาม Notion P2 AI Sales Assistant)

**Architecture:** ตารางภายใน `dsales_segment_links` (รุ่น × ตัวชี้สินค้า 3 แบบ: หน้าเว็บ Bebeplay / สินค้าบน Shopee / prefix ของ SKU) · ไม่คัดลอกข้อมูลสินค้ามาเก็บ: อ่านสดตอนเรียกผ่านฟังก์ชัน `security definer` ใน `dsales` จาก `bebeplay_web.*` (เว็บ), `public.platform_product_listings` (Shopee snapshot รายวันจาก repo `Ecommerce_discount`) และ `public.product_data` (SKU master) · สคริปต์ AI ใน `tools/segment-links/` เสนอรุ่นใหม่ + การผูกครั้งแรก ให้ผู้ใช้ตรวจก่อนเขียน

**หลักของ Direct Sale (ผู้ใช้ 2026-12-16):** Direct Sale = เครื่องมือช่วยเซลล์ ขุดแชตไม่ให้ลูกค้าหลุด ตามลูกค้าเก่า และปิดการขาย — ไม่ใช่บอทตอบลูกค้า (chatbot เป็นอีกโปรเจกต์) · AI ช่วยร่าง/ชี้เป้า เซลล์เป็นคนตรวจและกดส่งเสมอ · ข้อมูลที่ AI ใช้มาจากฐานข้อมูลเราเท่านั้น

**ตำแหน่งใน Notion (Direct Sale App → Feature List):** อยู่ใน Phase **P2 AI Sales Assistant** เป็นงานเตรียมข้อมูลให้ #39 "AI ร่างข้อความ Personalize" · แผนถัดไป = `docs/superpowers/plans/2026-12-17-p2-ai-sales-assistant.md` (#33 #39 #43 #34 #35 #36) · **ชื่อ "แผน 2 / 2.5" เป็นลำดับงานลูกค้าใหม่ใน repo ไม่ใช่ Phase P2 / P3 ของ Notion** — P3 ใน Notion = CDP Sync & Persona (คนละงาน)

**Tech Stack:** Supabase Postgres (plpgsql) ผ่าน MCP · Next.js 15 / React 19 / TypeScript strict · Vitest · Playwright

**ต่อจาก:** `docs/superpowers/plans/2026-12-15-new-leads-plan-2-ad-posts.md` (migration `20261215100000_dsales_ad_posts` apply production แล้ว 2026-12-16) — **เริ่มแผนนี้หลังแผน 2 merge แล้ว** (ใช้ไฟล์เดียวกันหลายไฟล์: `AdPostsPage`, `lib/domain/adPosts.ts`, `rpc.ts`)

**Branch:** `feat/segment-catalog` จาก `main` หลังแผน 2 merge

**กฎของ repo (จาก `CLAUDE.md`):** test ล้มก่อน → dry run ในธุรกรรมเดียว → `apply_migration` → test ผ่าน → regression ทีละไฟล์ · RPC ใหม่ `security definer` + `set search_path = dsales, public` + `dsales_uid()` + revoke/grant · ตารางภายในห้าม grant · **ห้ามแก้ schema อื่น (`public`, `bebeplay_web`) อ่านอย่างเดียว** · ข้อความบนจอภาษาไทย · สีจาก `styles/tokens.css` เท่านั้น · ห้าม push/merge/apply production โดยไม่ถาม

---

## ข้อมูลจริง ณ 2026-12-16 (ที่มาของการตัดสินใจ)

| แหล่ง | มีอะไร | ครอบคลุม |
|---|---|---|
| `dsales_product_segments` | 36 แถว: 31 หมวด + **5 รุ่น** (ทั้งหมดในหมวด Baby Fence) | `dsales_ad_posts` 493 โพสต์ ยังไม่ได้ระบุหมวดเลย (Task 6 ของแผน 2 ยังไม่ทำ) |
| `bebeplay_web.products` + `variants` + `product_images` + `product_reviews` | 180 สินค้า (active 164), 579 variant, `description_html` เฉลี่ย ~2,900 ตัวอักษร (มีเนื้อหา 168), รูป 178 สินค้า, รีวิว 108 / 46 สินค้า, `sku_prefix` 175 | **Bebeplay เท่านั้น** (variant ที่มี `HOT` = 0) · `age_min_months` / `material` / `certifications` ว่างทุกแถว · `product_type` ไม่เป็นระบบ (ว่าง 85) |
| `public.platform_product_listings` (Shopee, `source_file = 'open_api'`, sync ทุกวัน) | ชื่อ, SKU, ราคา, สต็อก, รูป ต่อ variation | Bebeplay official (`405937651`) 179 สินค้า / 630 variation · HostTail (`333418828`) 115 / 506 · **ไม่มี description / attribute** (repo `Ecommerce_discount` ยังไม่เก็บ) · ตาราง 78 MB, snapshot รายวัน |
| `public.product_data` | SKU master 2,859 แถว, `category` ชื่อตรงกับหมวดในแผน 2, รูป `image_sku_url` | Hosttail active 605 SKU (ไม่อยู่บน Shopee 222) · `brand` ตัวพิมพ์ไม่ตรง (`Hosttail`/`HostTail`, `Bebeplay`/`BEBEPLAY`) · บาง SKU เป็นตัวเลขล้วน (`21072246`) |

**สินค้า ≠ ตระกูล SKU:** หน้าเว็บ 23 หน้ามี SKU หลายตระกูล (เช่น "ที่กั้นเตียง Super Safety" = `FBFBBPBF02`, `BF03`, คานยึด `AC02`) และ 30 ตระกูลอยู่หลายหน้า → ผูกรุ่นกับ "หน้าสินค้า" เป็นหลัก ใช้ prefix เป็นทางสำรอง

---

## ตัดสินใจตอนเขียนแผน (2026-12-16)

1. **ผูก 3 แบบในตารางเดียว** `dsales_segment_links (segment_id, kind, ref)`:
   - `web` → `ref` = `bebeplay_web.products.id` (uuid เป็น text) · ได้ SKU จาก `variants`, description, รูป, รีวิว, ลิงก์จาก `handle`
   - `shopee` → `ref` = `'{shop_id}:{item_id}'` · ได้ SKU/ราคา/สต็อก/รูปจาก snapshot ล่าสุดของร้าน, ลิงก์ `https://shopee.co.th/product/{shop_id}/{item_id}`
   - `prefix` → `ref` = ตระกูล SKU หรือ SKU เต็ม · ตรงเมื่อ `sku = ref or sku like ref || '-%'` (ไม่ใช้ `like ref || '%'` ตรง ๆ เพราะ `FFBBBPHB0` จะกิน `HB03` และ `HB04`) · ใช้กับสินค้าที่ไม่อยู่บนเว็บ/Shopee
   - ผูกได้เฉพาะ **รุ่น** (`model is not null`) — หมวดทั้งหมวดผูกไม่ได้ (`invalid_segment`) เพราะ 1 หมวดมีหลายสิบสินค้า ส่งรายละเอียดไม่ได้
2. **อ่านสด ไม่ cache** — ข้อมูลเว็บแก้ได้ตลอด ราคา/สต็อก Shopee เปลี่ยนทุกวัน · `platform_product_listings` มี index `(platform, shop_id, product_id, variation_id, snapshot_date)` และ `(variation_sku)` พอสำหรับอ่านทีละรุ่น · **วัดตอน dry run เป้า < 300 ms ต่อรุ่น** ถ้าเกินค่อยเพิ่มตาราง cache ใน `dsales` ที่ cron เติมวันละครั้ง (ห้ามสร้าง index ใน `public`)
3. **ร้าน Shopee ที่นับเป็นแบรนด์** = setting ใหม่ `shopee_brand_shops` = `{"bebeplay": ["405937651"], "hosttail": ["333418828"]}` — ไม่รวม Bebeshop official (`74389629`) จนกว่าผู้ใช้ยืนยัน (**ถามผู้ใช้ใน Task 1**)
4. **ลิงก์หน้าเว็บ** = setting ใหม่ `web_product_url_template` = `{"bebeplay": "https://<โดเมน>/products/{handle}"}` — ยังไม่รู้โดเมนและรูปแบบ path (**ถามผู้ใช้ใน Task 1**) ไม่มีค่า = ไม่แสดงลิงก์เว็บ (ยังมีลิงก์ Shopee)
5. **ลิงก์ที่ให้เซลล์ใช้ก่อน = เว็บ แล้วค่อย Shopee** — เรื่องนี้เกี่ยวกับ "ลูกค้าไปจ่ายเงินที่ไหน" ไม่เกี่ยวกับใครเขียนข้อความ (ข้อความที่ AI ร่างแล้วเซลล์กดส่งยังเป็นผลงานเซลล์): ถ้าลูกค้าแชตกดลิงก์ไปจ่ายบน Shopee บิลอาจผูกกลับมาที่ลีดไม่ได้ (ปิดการขายอัตโนมัติจับบิลด้วยเบอร์ ส่วนออเดอร์ Shopee ใช้รหัสผู้ซื้อของ Shopee — ยังไม่ได้ตรวจ) จึงแสดงลิงก์ Shopee พร้อมป้าย "Shopee" ให้เซลล์เลือกเอง ไม่ใช่ค่าเริ่มต้น และแผน P2-AI ให้ AI ใส่ลิงก์หลักตามลำดับเดียวกัน
6. **Description ส่งออกเป็นข้อความล้วน** (ตัด HTML ในฟังก์ชัน, รวมบรรทัดว่าง, ตัดที่ 4,000 ตัวอักษร) — แผน P2-AI ส่งให้ AI ต่อได้เลย · description ของ Shopee/attribute ยังไม่มี (ดู "งานนอก repo")
7. **ไม่แตะข้อมูลลูกค้าใน `bebeplay_web`** (`customers`, `orders`, `customer_addresses`) — ฟังก์ชันอ่านเฉพาะ `products`, `variants`, `product_images`, `product_reviews`, `variant_stock`
8. **เลขไฟล์ test = `39_segment_catalog.sql`** (`38_` = แผน 2, `37_` PR #16 จองไว้)

## ตัวอย่างใช้งานที่ข้อมูลชุดนี้ต้องรองรับ (ผู้ใช้ 2026-12-16 — ทำจริงในแผน P2-AI)

1. ห้องลูกค้าใหม่ สถานะดีล `warm_*` (กำลังเทียบสินค้า)
2. ทักมาจากแอด Homie / Baby Steps 4in1 (ป้าย หมวด › รุ่น จากแผน 2)
3. ก่อนหน้านี้เซลล์ส่งรูปและรายละเอียดสินค้าไปแล้ว (อยู่ในแชตฝั่งแอดมิน)
4. ใกล้หลุดกรอบ 7 วัน (`urgent`) → AI ร่างข้อความ: รายละเอียด/จุดขายที่**ยังไม่ได้ส่ง** + รีวิวจากลูกค้าจริง
5. เซลล์ตรวจ แก้ แล้วกดส่ง

สิ่งที่แผน 2.5 ต้องให้ได้เพื่อรองรับข้อ 4:
- **จุดขาย** = description ข้อความล้วนของรุ่น (เว็บ) — AI เทียบกับข้อความแอดมินในแชตเพื่อเลือกเฉพาะส่วนที่ยังไม่ได้บอก (การเทียบอยู่ในแผน P2-AI)
- **รีวิว** = ไม่ใช่แค่คะแนนเฉลี่ย ต้องคืน **ข้อความรีวิวตัวอย่าง** ≤ 5 รายการต่อรุ่น (`rating ≥ 4`, มีข้อความ, ใหม่ก่อน, มีรูปก่อน) พร้อม `variant_label` — **ไม่คืน `author_name`** (ชื่อลูกค้าคนอื่น ไม่ส่งต่อในแชต) · Hosttail ยังไม่มีรีวิว (ไม่มีหน้าเว็บ และ sync Shopee ไม่ได้เก็บ)
- **แอดที่โปรโมต 2 รุ่น** (เช่น Homie + Baby Steps 4in1): แผน 2 ให้ 1 โพสต์มี `segment_id` เดียว → ให้สร้างรุ่นรวม (เช่น "Homie + Baby Steps 4in1") แล้วผูกทั้งสองหน้าสินค้าเข้ากับรุ่นนั้น ไม่ต้องแก้ตารางของแผน 2 (**ถามผู้ใช้ใน Task 1** ว่าแอดแบบนี้มีบ่อยแค่ไหน ถ้าบ่อยค่อยเปลี่ยนเป็นหลายรุ่นต่อโพสต์)

## ไม่อยู่ในแผนนี้

- **AI ร่างข้อความ → เซลล์ตรวจแก้ → กดส่ง** (ผู้ใช้ยืนยัน 2026-12-16): เซลล์กด "ร่างข้อความ" บนห้อง/ลีด → AI ร่างจากข้อมูลในฐานข้อมูลเราเท่านั้น (`dsales_segment_catalog` ของรุ่นที่สนใจ + แชตล่าสุดของห้อง + ประวัติบันทึก) → เซลล์ตรวจ/แก้ในช่องข้อความ → กดส่งผ่านคิว worker JST เดิม (`dsales_new_lead_send` / `dsales_enqueue_outreach`) · ข้อความออกในนามเซลล์และนับผลงานเซลล์ตามเดิม (AI ไม่ส่งเอง ไม่มีโหมดอัตโนมัติ) · ห้ามให้ AI ใส่ข้อมูลที่ไม่มีใน catalog (ราคา/สเปก/โปร) → **แผน P2-AI** พร้อมการขุดแชตหาห้องที่ควรตาม
- ตัวแปร template `{สินค้า}` / `{ลิงก์}` และการส่งรูปผ่าน worker → แผน P2-AI
- "เคยซื้อรุ่นนี้แล้ว" จาก `lendi_purchase_lines.sku` (ลูกค้าใหม่ตามนิยามยังไม่มี order — มีประโยชน์กับลูกค้าเก่า/แคมเปญ) → แผน P2-AI
- แก้ `dsales_product_search` ของแคมเปญให้เลือกรุ่นแทน keyword → ภายหลัง

## งานนอก repo (แจ้งทีมที่ดูแล ไม่ทำในแผนนี้)

- **`Ecommerce_discount`:** ให้ sync Shopee เก็บ `description` + `attribute_list` + น้ำหนัก/ขนาด ลง **ตารางใหม่ 1 แถว/สินค้า** (อัปเดตเมื่อเปลี่ยน) ไม่ใช่เพิ่มคอลัมน์ใน snapshot รายวัน · ข้อมูลมีอยู่แล้วใน `get_item_base_info` ที่ `lib/shopee-products.ts` เรียกอยู่ · ได้มาเมื่อไหร่ เพิ่มเป็นแหล่ง description ของ Hosttail ใน migration ถัดไป
- **เว็บ Bebeplay:** เติม `age_min_months` / `material` / `certifications` (ใช้ร่วมกับ chatbot)

---

## File Structure

| ไฟล์ | หน้าที่ |
|---|---|
| Create `supabase/tests/39_segment_catalog.sql` | SQL test |
| Create `supabase/migrations/2026121X100000_dsales_segment_catalog.sql` | ตาราง `dsales_segment_links`, setting 2 ตัว, ฟังก์ชันภายใน `dsales_segment_skus`, RPC 4 ตัว |
| Modify `lib/api/types.ts`, `lib/api/rpc.ts` (+ `rpc.test.ts`) | `SegmentCatalogJson`, `CatalogSearchItem`, wrapper |
| Create `lib/domain/segmentCatalog.ts` + `.test.ts` | ช่วงราคา, เลือกลิงก์หลัก, ข้อความคัดลอก, สรุปการผูก |
| Create `lib/fixtures/segmentCatalog.ts` | ข้อมูลตัวอย่าง (โหมด fixture) |
| Create `components/adPosts/SegmentLinksEditor.tsx` | จัดการสินค้าที่ผูกกับรุ่น (หัวหน้า) ในหน้า `/setup/ad-posts` |
| Create `components/newLeads/ProductCard.tsx` | การ์ดสินค้าในประวัติห้องลูกค้าใหม่ |
| Modify `components/adPosts/*` (ส่วนจัดการหมวด › รุ่น), `components/newLeads/NewLeadHistoryModal.tsx` | เสียบ editor / การ์ด |
| Modify `styles/app.css` | `.seg-links`, `.product-card` |
| Create `tools/segment-links/` | สคริปต์ AI เสนอรุ่นใหม่ + การผูก + ไฟล์ผลลัพธ์ |
| Modify `CLAUDE.md`, `docs/DATABASE.md` | เอกสาร |

---

### Task 1: ยืนยันค่าที่ยังไม่รู้กับผู้ใช้ (ก่อนเขียนโค้ด)

- [ ] โดเมน + รูปแบบ path หน้าสินค้าเว็บ Bebeplay (ตรวจด้วยการเปิด 1 handle จริง เช่น `bebeplay-hugbear-v2`)
- [ ] ร้าน Shopee ที่นับเป็นแบรนด์: Bebeplay official + HostTail เท่านั้น หรือรวม Bebeshop official ด้วย
- [ ] ลิงก์ที่แสดงก่อน: เว็บก่อน Shopee (ตัดสินใจข้อ 5) ตกลงไหม
- [ ] แอดที่โปรโมตหลายรุ่นพร้อมกัน (เช่น Homie + Baby Steps 4in1) ใช้ "รุ่นรวม" พอไหม หรือต้องให้ 1 โพสต์มีหลายรุ่น

### Task 2: SQL test (ต้องล้มก่อน)

**Files:** Create `supabase/tests/39_segment_catalog.sql`

- [ ] เขียน test (`begin; … rollback;`) ใช้สินค้าจริงที่มีอยู่ (อ่านอย่างเดียว) + รุ่นทดสอบที่สร้างใน test:
  - `dsales_segment_link_set(p_segment_id, p_kind, p_ref, p_on)` หัวหน้าเพิ่ม/ลบได้ · เซลล์ = `forbidden` · หมวด (`model is null`) / รุ่นที่ปิดใช้ = `invalid_segment` · `kind` อื่น = `invalid_kind` · `ref` ที่ไม่มีจริง = `not_found` (web: ไม่มี product id, shopee: ไม่มี item ใน snapshot ล่าสุดของร้านในแบรนด์, prefix: ไม่มี SKU ตรงใน `product_data`/`variants`/listings) · ซ้ำ = ไม่ error (idempotent)
  - `dsales_segment_skus(segment_id)` (ภายใน): รวม SKU จาก 3 แบบไม่ซ้ำ · prefix `FFBBBPHB03` ได้ `FFBBBPHB03-S-GYW` แต่ไม่ได้ `FFBBBPHB04-…` · SKU เต็มตัวเลขล้วนตรงตัว
  - `dsales_segment_catalog(p_segment_id)` (สมาชิก) คืน `{segment, items:[{kind, ref, title, url, image, price_min, price_max, stock, skus}], description, reviews:{avg, count, top:[{rating, body, variant_label, has_media, reviewed_at}]}}` · `top` ≤ 5 (rating ≥ 4, มีข้อความ, มีรูปก่อน แล้วใหม่ก่อน) และ**ไม่มี `author_name`** · ราคาเว็บแปลงจากสตางค์เป็นบาท · Shopee ใช้ snapshot ล่าสุดของร้านนั้น · ไม่มี setting ลิงก์เว็บ = `url` null · description ไม่มีแท็ก HTML และยาว ≤ 4,000
  - `dsales_catalog_search(p_q, p_brand)` (หัวหน้า) ค้นชื่อ/handle/SKU ทั้งเว็บและ Shopee ≤ 30 แถว · คำค้นสั้นกว่า 2 ตัว = `[]` · เซลล์ = `forbidden`
  - `dsales_product_segments_list()` คืน `links` (จำนวนที่ผูกต่อแบบ) เพิ่ม — เรียกแบบเดิมได้
  - ตารางใหม่ `authenticated` อ่านตรงไม่ได้ · RPC ไม่คืนคอลัมน์จาก `bebeplay_web.customers` / `orders`
- [ ] รันด้วย `execute_sql` → ต้องล้ม (function ไม่มี)

### Task 3: Migration

**Files:** Create `supabase/migrations/2026121X100000_dsales_segment_catalog.sql` (เลขเวลาตามวันที่ลงมือ)

- [ ] ตาราง `dsales_segment_links (segment_id bigint references dsales_product_segments on delete cascade, kind text check in ('web','shopee','prefix'), ref text not null, created_by uuid, created_at timestamptz default now(), primary key (segment_id, kind, ref))` — revoke all จาก `authenticated`/`anon` + RLS ไม่มี policy
- [ ] setting `shopee_brand_shops`, `web_product_url_template` (ค่าจาก Task 1)
- [ ] `dsales_segment_skus(p_segment_id)` (ภายใน ไม่ grant) — ใช้ร่วมกันใน catalog และแผน P2-AI
- [ ] RPC `dsales_segment_link_set`, `dsales_segment_catalog`, `dsales_catalog_search` + drop/create `dsales_product_segments_list` คืน `links` (ตรวจลำดับคอลัมน์ให้ wrapper เดิมยังใช้ได้)
- [ ] dry run (`begin;` + migration + test + `rollback;`) แล้ววัด `dsales_segment_catalog` ของรุ่นที่ผูกหลายหน้า (เช่น HugBear) เป้า < 300 ms และ `dsales_catalog_search('คอก', null)` เป้า < 500 ms
- [ ] **ถามผู้ใช้ก่อน** แล้ว `apply_migration` name `dsales_segment_catalog` → รัน 39 ผ่าน → regression 38, 36 ทีละไฟล์

### Task 4: ชนิด + wrapper + domain (เขียน test ก่อน)

- [ ] `lib/domain/segmentCatalog.test.ts`:
  - `priceRange` (เท่ากัน = ราคาเดียว `฿1,290`, ต่างกัน = `฿990–1,290`, ไม่มีราคา = `—`)
  - `primaryLink` (web ก่อน shopee, ไม่มี url ข้าม)
  - `copyText(catalog)` ข้อความสั้นที่เซลล์วางในแชต = ชื่อรุ่น + ช่วงราคา + ลิงก์หลัก (ไม่มี description)
  - `linkSummary(links)` สำหรับรายการรุ่น (`เว็บ 2 · Shopee 1 · SKU 1` / `ยังไม่ผูกสินค้า`)
- [ ] `lib/domain/segmentCatalog.ts`, `lib/api/types.ts`, `lib/api/rpc.ts` (`getSegmentCatalog`, `searchCatalog`, `setSegmentLink`) + `rpc.test.ts`
- [ ] error ใหม่ใน `lib/api/errors.ts`: `invalid_kind` ("ประเภทสินค้าไม่ถูกต้อง"), `invalid_segment` ใช้ข้อความเดิมของแผน 2
- [ ] `lib/fixtures/segmentCatalog.ts` + โหมด fixture เขียนในหน่วยความจำ + toast `FIXTURE_NO_WRITE` เหมือนแผน 2

### Task 5: จัดการสินค้าที่ผูกกับรุ่น (`/setup/ad-posts`)

- [ ] ในส่วนจัดการหมวด › รุ่น: แต่ละรุ่นแสดง `linkSummary` + ปุ่ม "ผูกสินค้า" (หัวหน้า) → `SegmentLinksEditor`
- [ ] `SegmentLinksEditor` (popup, bottom sheet บนมือถือ):
  - รายการที่ผูกแล้ว: รูปเล็ก + ชื่อ + ป้าย `เว็บ` / `Shopee` / `SKU` + จำนวน SKU + ปุ่มเอาออก
  - ช่องค้น (debounce 300 ms) → `dsales_catalog_search` → กดเพิ่ม
  - ช่องเพิ่ม prefix SKU เอง (แสดงจำนวน SKU ที่ตรงก่อนบันทึก)
  - ตัวอย่าง `dsales_segment_catalog` ด้านล่าง (ช่วงราคา, สต็อกรวม, ลิงก์)
- [ ] ปุ่มที่เขียนข้อมูลใช้ `once(key, fn)` · error ผ่าน `toastError`
- [ ] เซลล์เห็นอ่านอย่างเดียว (ไม่มีปุ่ม) · ไม่เลื่อนแนวนอนที่ 390px

### Task 6: การ์ดสินค้าบนแท็บลูกค้าใหม่

- [ ] `NewLeadHistoryModal`: ห้องที่มีรุ่น (segment มี `model`) แสดง `ProductCard` บนสุด = รูปแรก + ชื่อรุ่น + ช่วงราคา + สต็อก ("หมด" เมื่อ 0) + ลิงก์หลัก + ลิงก์ Shopee (ป้าย "Shopee") + ปุ่ม "คัดลอก" (`copyText`) · ไม่โหลด description บนการ์ด (ยาว ใช้ในแผน P2-AI)
- [ ] ห้องที่มีแค่หมวด / รุ่นยังไม่ผูก = ไม่แสดงการ์ด (ไม่แสดงข้อความว่าง)
- [ ] โหลด catalog เมื่อเปิด popup เท่านั้น (ไม่โหลดต่อแถวในตาราง)

### Task 7: AI เสนอรุ่น + การผูกครั้งแรก (`tools/segment-links/`)

- [ ] สคริปต์อ่าน (อ่านอย่างเดียว): หน้าเว็บ active 164 หน้า, สินค้า Shopee ของ 2 ร้านใน snapshot ล่าสุด, `product_data.category`, ชื่อแคมเปญ/ชุดโฆษณาจาก `fb_ads_*` ของโพสต์ใน `dsales_ad_posts`
- [ ] Claude เสนอ:
  1. **รุ่นใหม่** ต่อหมวด (ตอนนี้มี 5 รุ่น) — ตั้งชื่อตามที่ทีมเรียกในชื่อแคมเปญ/หน้าเว็บ (เช่น HugBear, RollSafe, Flow Fence) เฉพาะรุ่นที่มีโฆษณาหรือขายจริง
  2. **การผูก** รุ่น → หน้าเว็บ (เทียบ `handle` / `title`) → สินค้า Shopee (เทียบชื่อ + SKU ร่วม) → prefix สำหรับ SKU ที่ไม่อยู่ทั้งสองแหล่ง (Hosttail ส่วนใหญ่)
  3. ไม่มั่นใจ = เว้นว่าง
- [ ] เขียนผลเป็นไฟล์ใน `tools/segment-links/` (รุ่นใหม่, การผูก, เหตุผลสั้น) → **สรุปให้ผู้ใช้ดูก่อน** (จำนวนรุ่นใหม่ต่อหมวด, สัดส่วนที่ผูกได้, ตัวอย่าง 10 รายการ) → SQL ครั้งเดียวหลังผู้ใช้ตกลง
- [ ] ทำ **ก่อนหรือพร้อม** Task 6 ของแผน 2 (AI ระบุหมวด › รุ่นของโพสต์) — ถ้ารุ่นมีครบก่อน AI จะระบุโพสต์ลงระดับรุ่นได้มากกว่าแค่หมวด

### Task 8: ตรวจ + เอกสาร

- [ ] `npm run typecheck`, `npm run lint`, `npm test`
- [ ] e2e: popup `SegmentLinksEditor` 1440 + 390, การ์ดสินค้าใน popup ประวัติ `/mine?tab=new` + `mobile-fit` (baseline ใหม่บนเครื่องที่โหลดฟอนต์ได้)
- [ ] `CLAUDE.md` (รายการ migration + ข้อควรรู้: ห้ามแก้ `bebeplay_web` / `platform_product_listings`, prefix ใช้ `sku like ref || '-%'`, ข้อมูล Shopee ไม่มี description), `docs/DATABASE.md` (ตาราง/RPC ใหม่ + แหล่งข้อมูลสินค้า 3 แหล่ง)

---

## ข้อจำกัดที่รู้แล้ว

- **Hosttail ไม่มี description** จนกว่า `Ecommerce_discount` จะเก็บจาก Shopee — การ์ดสินค้าใช้ได้ (รูป ราคา ลิงก์ Shopee) แต่แผน P2-AI จะยังไม่มีข้อความรายละเอียดให้ AI ของ Hosttail
- **Snapshot Shopee ช้าได้ 1 วัน** (sync วันละครั้ง) — สต็อกบนการ์ดเป็นค่าประมาณ ใช้ `bebeplay_web.variant_stock` สำหรับ Bebeplay เมื่อมี
- **สินค้าบนเว็บถูกลบ/เปลี่ยน id** → การผูกแบบ `web` ค้าง: catalog ข้ามแถวที่หาไม่เจอ และ `dsales_product_segments_list` นับเฉพาะที่ยังเจอ (แสดง "ผูกไว้แต่หาไม่เจอ N" ในหน้า editor)
- Shopee `item_id` เปลี่ยนเมื่อร้านลงสินค้าใหม่แทนตัวเดิม → ต้องผูกใหม่ (prefix ไม่ได้รับผลกระทบ จึงแนะนำให้ผูก prefix คู่ไว้สำหรับรุ่นหลัก)
