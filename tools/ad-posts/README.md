# tools/ad-posts — AI ระบุหมวด › รุ่นของโพสต์โฆษณา (ครั้งเดียว)

Task 6 ของแผน `docs/superpowers/plans/2026-12-15-new-leads-plan-2-ad-posts.md` — ตั้งหมวด › รุ่นให้โพสต์ที่มีอยู่แล้วทีเดียว (โพสต์ใหม่หลังจากนี้ หัวหน้าตั้งเองในหน้า `/ad-posts`)

**สคริปต์ไม่เขียนฐานข้อมูลเอง** — เขียนผลเป็นไฟล์ให้ผู้ใช้ตรวจ แล้วค่อยรัน SQL ที่ได้ (ข้อมูลจริง: ต้องถามผู้ใช้ก่อนเสมอ)

## ขั้นตอน

1. **ดึงข้อมูล (อ่านอย่างเดียว):** รัน `export.sql` ผ่าน MCP `execute_sql` ทีละช่วง (แทน `:offset` / `:limit` เช่น 0/250 แล้ว 250/250) รวมผลเป็น `data/input.json` ด้วย `parseExport` + `mergePosts` ใน `lib.mjs` และเก็บรายการหมวด › รุ่นที่ active (`id, category, model`) เป็น `data/segments.json`
   - ต่อโพสต์: ชื่อแอด, ทุกแคมเปญ/ชุดโฆษณาใน `fb_ads_*` ที่ใช้ชื่อแอดนี้, ข้อความแรก ๆ ของ 3 ห้องล่าสุด (ลูกค้า 2 + แอดมิน 2, ตัด 140 ตัวอักษร, ปิดเลข ≥ 6 หลัก, ข้ามคำทักทาย/ข้อความระบบที่มีชื่อลูกค้า)
   - `data/` อยู่ใน `.gitignore` — มีข้อความแชตจาก production ห้าม commit
2. **ให้ AI ระบุ:** ต้องมี `ANTHROPIC_API_KEY` ใน `.env.local` (หรือ `ant auth login`)
   ```bash
   node tools/ad-posts/tag.mjs --limit 10   # ลองก่อน
   node tools/ad-posts/tag.mjs              # ทั้งหมด (Claude Opus 5.5, effort low, พร้อมกัน 5)
   ```
   ได้ `data/results.json` (ทุกโพสต์ + เหตุผล), `data/summary.json` (จำนวนต่อหมวด › รุ่น, ที่ไม่ตั้ง, รุ่นที่ AI เสนอเพิ่ม), `data/apply.sql`
3. **ตรวจกับผู้ใช้** — สรุปจาก `summary.json` + ตัวอย่างใน `results.json`
4. **หลังผู้ใช้ตกลง:** รัน `data/apply.sql` ผ่าน `execute_sql` — ตั้ง `segment_id`, `source = 'ai'`, `ai_note` เฉพาะโพสต์ที่ยัง `segment_id is null` (ไม่ทับที่หัวหน้าตั้งเอง) และเฉพาะความมั่นใจ ≥ `--min` (ค่าเริ่ม 0.7)

รุ่นที่ AI เสนอแต่ไม่มีในรายการ (`suggestions`) ไม่ถูกสร้างอัตโนมัติ — เพิ่มเองในหน้า `/ad-posts` แล้วรันใหม่เฉพาะโพสต์ที่ยังไม่ระบุได้

## Test

```bash
node --test tools/ad-posts/
```
