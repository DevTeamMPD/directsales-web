# P3 แผน 3.1: การ์ด Persona จาก CDP ในป๊อปอัปลูกค้า

spec: `docs/superpowers/specs/2026-12-18-p3-cdp-persona-design.md` (ข้อ 7 แผน 3.1)

**ผู้ใช้เลือก 2026-12-21:** ใช้กับทุกสมาชิก CDP (ไม่กรอง consent — เซลล์ดูภายใน) · เก็บข้อมูลสัตว์เลี้ยง (ขาย Hosttail) · Segment CDP → dsales แปลกติกาเอง (แผน 3.2) · เริ่มที่แผน 3.1

## Task 1: SQL test ✅
- `supabase/tests/41_personas.sql` — สิทธิ์ตาราง, จำนวนแถว = สมาชิกที่เบอร์ตรงฐาน, refresh รอบสองเขียน 0 แถว < 3 วินาที, ลูก/สัตว์เลี้ยงครบไม่มีชื่อ, อายุ/กำหนดคลอด/ประกันคำนวณตอนอ่าน, สิทธิ์เซลล์/หัวหน้า/ไม่ใช่สมาชิก
- รันก่อน migration: ล้ม (`relation "dsales.dsales_personas" does not exist`) ✅

## Task 2: Migration ✅ (apply production 2026-12-21)
- `supabase/migrations/20261221100000_dsales_personas.sql`: ตาราง `dsales_personas` (ภายใน), `dsales_refresh_personas()`, `dsales_persona(p_phone)`, cron `dsales-refresh-customer-base` เรียก refresh ต่อท้าย
- Dry run (migration ไม่รวม `cron.alter_job` + test ในธุรกรรมเดียว rollback): `personas=3316, refresh_s=0.160 | OK 41_personas`
- [x] `apply_migration` name `dsales_personas` (ผู้ใช้อนุญาต 2026-12-21) · cron `dsales-refresh-customer-base` มี `dsales_refresh_personas()` ต่อท้ายแล้ว
- [x] `41_personas.sql` บน production: `personas=3316, refresh_s=0.185 | OK` · regression `12_rooms_for_phones.sql` OK (0.185 s), `31_lead_json_rfm.sql` OK

## Task 3: เว็บ ✅
- `lib/api/types.ts` `PersonaJson` · `lib/api/rpc.ts` `getPersona` (+ test)
- `lib/domain/persona.ts` (`ageText`, `childText`, `petText`, `warrantyText`, `warrantySoon`, `hasPersonaInfo`) + `persona.test.ts`
- `components/persona/PersonaCard.tsx` ใน `CustomerModal` ใต้ข้อมูลลูกค้า — แสดงเฉพาะ `live` (โหมด fixture ไม่ render → e2e ที่เทียบข้อความกับ prototype ไม่เปลี่ยน)
- CSS `.persona*` ใน `styles/app.css` ใช้ token เดิมเท่านั้น
- typecheck / lint / vitest 406 ผ่าน

## Task 4: ตรวจบนเว็บจริงหลัง apply
- [ ] เปิดป๊อปอัปลีดที่เป็นสมาชิก CDP (มีลูก / กำหนดคลอด / สัตว์เลี้ยง / ประกัน) และที่ไม่ใช่สมาชิก ทั้งเดสก์ท็อปและ 390px
