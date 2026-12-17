import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_NO_WRITE } from '../lib/constants';
import { pinAllBrands } from './brand-pin';

// ส่งข้อความผ่าน JST worker (spec 2026-11-20 ข้อ 6) — หน้าใหม่ไม่มีใน prototype: ตรวจ DOM + ภาพของตัวเอง
// (baseline ใน e2e/__screenshots__/app/) โหมด fixture: ข้อมูลจาก lib/fixtures/outreach.ts
const APP = 'http://127.0.0.1:3100';
const SIZES = [
  { tag: 'mobile', width: 390, height: 844 },
  { tag: 'desktop', width: 1440, height: 900 },
] as const;
const TEST_MODE_TEXT = 'โหมดทดสอบ: ข้อความทั้งหมดจะถูกส่งไปห้องทดสอบ';
const OWN = { maxDiffPixelRatio: 0.001, threshold: 0.1 } as const;

// baseline ถ่ายตอนแสดงทุกแบรนด์ (ผู้ใช้ fixture เป็นหัวหน้า) — ตัวสลับแบรนด์ตรวจใน brand-switch.spec.ts
test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

async function settle(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(200);
}

/** มือถือ: select ตัวกรอง/ล้างตัวกรอง อยู่ในแผ่นตัวกรอง (ปุ่ม #base-filter-btn) — เปิดแผ่น ทำ fn แล้วปิด · จอกว้าง: ทำ fn บนหน้าเลย */
async function inFilters(page: Page, fn: () => Promise<void>) {
  const btn = page.locator('#base-filter-btn');
  const phone = await btn.isVisible();
  if (phone) await btn.click();
  await fn();
  if (phone) {
    await page.locator('#filter-done').click();
    await expect(page.locator('#filter-sheet')).toHaveCount(0);
  }
}

/** .main เป็นกล่อง scroll สูงเท่าจอ — ปลดให้ยาวตามเนื้อหาก่อนถ่าย #view (เหมือน visual-parity.spec.ts) */
async function unclip(page: Page) {
  await page.addStyleTag({
    content: 'html, body, .app, .main { height: auto !important; } .main { overflow: visible !important; } .topbar { position: static !important; }',
  });
  await settle(page);
}

for (const s of SIZES) {
  test.describe(`outreach ${s.tag} ${s.width}x${s.height}`, () => {
    test.use({ viewport: { width: s.width, height: s.height } });

    test('select customers on the pool, preview the message and send (fixture toast)', async ({ page }) => {
      await page.goto(`${APP}/pool`);
      await expect(page.locator('#view tbody tr')).toHaveCount(50, { timeout: 60_000 });
      await expect(page.locator('#sel-bar')).toHaveCount(0);
      const boxes = page.locator('#view tbody input[data-sel]');
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await expect(page.locator('#sel-bar b')).toHaveText('เลือก 2 คน');
      await expect(page.locator('#base-sel-page')).not.toBeChecked();
      // จำที่เลือกข้ามหน้า
      if (await page.locator('[data-pool=next]').isEnabled()) {
        await page.locator('[data-pool=next]').click();
        await expect(page.locator('#sel-bar b')).toHaveText('เลือก 2 คน');
        await page.locator('[data-pool=prev]').click();
        await expect(boxes.nth(0)).toBeChecked();
      }
      // หัวตารางเลือกทั้งหน้า (50 = เต็มเพดาน) แล้วเอาออก → กลับไปไม่มีที่เลือก
      await page.locator('#base-sel-page').check();
      await expect(page.locator('#sel-bar b')).toHaveText('เลือก 50 คน');
      await expect(page.locator('#sel-send')).toBeEnabled();
      await page.locator('#base-sel-page').uncheck();
      await expect(page.locator('#sel-bar')).toHaveCount(0);

      // แถว 1-2 = ลูกค้า Hosttail (มีห้อง Hosttail เท่านั้น), แถว 11 = ลูกค้า Bebeplay ที่มีห้อง LINE ของ Hosttail ด้วย (fixture chat_rooms)
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await boxes.nth(10).check();
      await expect(page.locator('#sel-bar b')).toHaveText('เลือก 3 คน');
      await page.locator('#sel-send').click();
      const modal = page.locator('.modal');
      await expect(modal.locator('h3')).toHaveText('ส่งข้อความ');
      // แบรนด์เริ่มต้น = แบรนด์ที่คนที่เลือกมีห้องแชตมากที่สุด
      await expect(page.locator('#so-brand')).toHaveValue('hosttail');
      await expect(page.locator('#so-brand-hint')).toHaveText('1 คนมีห้องของ Bebeplay · 3 คนมีห้องของ Hosttail');
      await expect(page.locator('#so-template option')).toHaveText(['ทาสแมวกลับมาซื้อ']);
      await expect(page.locator('#so-summary')).toHaveText('จะส่ง 3 รายการ · ข้าม 0 รายการ');
      await expect(page.locator('[data-preview]').first()).toContainText('สวัสดีครับ');
      await expect(page.locator('#so-send')).toHaveText('ส่ง 3 รายการ');

      // เปลี่ยนเป็น Bebeplay: ลูกค้า Hosttail ถูกข้าม พร้อมบอกว่ามีห้องของอีกแบรนด์
      await page.locator('#so-brand').selectOption('bebeplay');
      // tpl-bebe-3 (ใช้กับลูกค้าใหม่อย่างเดียว) ไม่อยู่ใน popup Direct Sale
      await expect(page.locator('#so-template option')).toHaveText(['ทักลูกค้าเก่า 6 เดือน']);
      await expect(page.locator('#so-summary')).toHaveText('จะส่ง 1 รายการ · ข้าม 2 รายการ');
      await expect(page.locator('[data-skip] .badge')).toHaveText(['มีห้องแชตของ Hosttail — เปลี่ยนแบรนด์ด้านบน', 'มีห้องแชตของ Hosttail — เปลี่ยนแบรนด์ด้านบน']);
      await expect(page.locator('#so-send')).toHaveText('ส่ง 1 รายการ');
      await settle(page);
      await expect.soft(modal).toHaveScreenshot(['app', `send-outreach-${s.tag}.png`], OWN);
      await expect(page.locator('#so-send')).toBeEnabled();
      await page.locator('#so-send').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });

    test('pool filters change the result count and the rows show the contact channels', async ({ page }) => {
      await page.goto(`${APP}/pool`);
      await expect(page.locator('#view tbody tr')).toHaveCount(50, { timeout: 60_000 });
      await expect(page.locator('#base-count')).toHaveText('พบ 67 คน');
      await expect(page.locator('#base-clear')).toBeDisabled();
      // กลุ่ม RFM (20261125140000) + จำนวนคนบนชิป · "ยังไม่จัดกลุ่ม" แสดงเฉพาะเมื่อมีลูกค้า (ข้อมูลตัวอย่างมีประวัติซื้อทุกคน)
      await expect(page.locator('[data-rfm] .lbl')).toHaveText(['Champion', 'Loyal', 'Promising', 'Need Attention', 'Hot', 'Warm', 'Cold', "Shouldn't Lose", 'Sleepers', 'Lost']);
      await expect(page.locator('[data-rfm=Loyal]')).toHaveAttribute('title', 'ซื้อ 4 ครั้งขึ้นไป · ซื้อล่าสุดไม่เกิน 90 วัน');
      await expect(page.locator('#base-sort option')).toHaveText(['มูลค่าสูงสุด', 'หายนานสุด', 'เพิ่งหายไป', 'ซื้อล่าสุด', 'ซื้อบ่อยสุด']);
      await inFilters(page, async () => {
        await expect(page.locator('#base-tag')).toBeVisible(); // Dev MPD เป็นหัวหน้า
      });

      // คอลัมน์ช่องทาง: ปุ่มโทร + ไอคอนห้องแชตทุกแถว ห้องที่ worker ส่งไม่ได้แสดงจางพร้อมเหตุผล
      const first = page.locator('#view tbody tr').first();
      await expect(first.locator('td').nth(2).locator('[data-call]')).toHaveCount(1);
      await expect(first.locator('[data-room] img')).toHaveCount(3);
      expect(JSON.parse((await first.locator('[data-room]').first().getAttribute('data-t')) ?? '{}')).toMatchObject({
        shop: 'LOA_hosttail', platform: 'line', brand: 'hosttail', chat: 'mom_ploy150_loa',
      });
      await expect(page.locator('#view tbody tr').nth(2).locator('[data-sendable="0"]')).toHaveCount(2);
      await expect(page.locator('#view tbody tr').nth(2).locator('[data-sendable="0"]').last()).toHaveAttribute('title', /เพจนอกแบรนด์/);
      await expect(page.locator('#view tbody tr').nth(2).locator('[data-sendable="0"]').first()).toHaveAttribute('title', /เกิน 7 วัน ส่งผ่าน worker ไม่ได้/);

      // ที่ติ๊กไว้คงอยู่หลังเปลี่ยนตัวกรอง
      await page.locator('#view tbody input[data-sel]').first().check();
      await page.locator('[data-rfm=Loyal]').click();
      await expect(page.locator('[data-rfm=Loyal]')).toHaveClass(/active/);
      await expect(page.locator('#base-count')).toHaveText('พบ 17 คน');
      await expect(page.locator('#view tbody tr')).toHaveCount(17);
      expect(new Set(await page.locator('#view tbody tr td:nth-child(5)').allInnerTexts())).toEqual(new Set(['Loyal']));
      await expect(page).toHaveURL(/\/pool\?rfm=Loyal$/);
      await expect(page.locator('#sel-bar b')).toHaveText('เลือก 1 คน');
      await expect(page.locator('#base-clear')).toBeEnabled();

      await page.locator('#base-chat').click();
      await inFilters(page, () => page.locator('#base-provider').selectOption('facebook').then(() => undefined));
      await expect(page.locator('#base-count')).toHaveText('พบ 5 คน');
      for (const tr of await page.locator('#view tbody tr').all()) await expect(tr.locator('[data-room] img[alt=Facebook]').first()).toBeVisible();

      // ล้างทั้งหมด: จอกว้าง = ปุ่มล้างตัวกรองบนหน้า · มือถือ = ล้างในแผ่นตัวกรอง (select) แล้วปิดชิปบนหน้าเอง
      if (s.tag === 'mobile') {
        await inFilters(page, () => page.locator('#filter-clear').click());
        await page.locator('[data-rfm=Loyal]').click();
        await page.locator('#base-chat').click();
      } else {
        await page.locator('#base-clear').click();
      }
      await expect(page.locator('#base-count')).toHaveText('พบ 67 คน');
      await expect(page.locator('[data-rfm=Loyal]')).not.toHaveClass(/active/);
      await expect(page).toHaveURL(/\/pool$/);

      await inFilters(page, async () => {
        await page.locator('#base-dormant').selectOption('366-');
        await page.locator('#base-sort').selectOption('dormant_desc');
      });
      await expect(page.locator('#base-count')).toHaveText(/^พบ \d+ คน$/);
      const days = (await page.locator('#view tbody tr td:nth-child(4) > div').allInnerTexts()).map((t) => Number(t.replace(/\D/g, '')));
      expect(days.length).toBeGreaterThan(0);
      expect(days.every((d) => d > 365)).toBe(true);
      expect(days).toEqual([...days].sort((a, b) => b - a));
    });

    test('outreach page lists the batches and opens the batch detail', async ({ page }) => {
      await page.goto(`${APP}/outreach`);
      await expect(page.locator('#ob-table tbody tr')).toHaveCount(2, { timeout: 60_000 });
      await expect(page.locator('#page-title')).toHaveText('ส่งข้อความ');
      await expect(page.locator('.nav-item.active')).toHaveAttribute('data-route', 'outreach');
      await expect(page.locator('[data-banner]')).toHaveText([TEST_MODE_TEXT]);
      await expect(page.locator('#ob-table thead th')).toHaveText(['เวลา', 'แบรนด์', 'Template', 'ผู้ส่ง', 'จำนวน', 'สถานะ']);
      await expect(page.locator('#ob-table tbody tr').first()).toContainText('4/11/2026 09:15');
      await expect(page.locator('#ob-table tbody tr').first().locator('.badge')).toHaveText(['ส่งแล้ว 2', 'รอส่ง 1', 'กำลังส่ง 1', 'ไม่สำเร็จ 1', 'ข้าม 1']);

      await page.locator('[data-batch=ob-demo-1]').click();
      const detail = page.locator('#ob-detail');
      await expect(detail.locator('tbody tr')).toHaveCount(5);
      await expect(detail.locator('tbody .badge')).toHaveText(['ส่งแล้ว', 'ส่งแล้ว', 'กำลังส่ง', 'ไม่สำเร็จ', 'รอส่ง']);
      await expect(detail.locator('[data-item=oq-4]')).toContainText('หมดช่วงส่งข้อความ');
      await expect(detail.locator('[data-item=oq-4] [data-call]')).toHaveAttribute('href', 'tel:0924363271');
      await expect(page.locator('#ob-skipped')).toContainText('ไม่พบห้องแชตของแบรนด์นี้');
      await expect(page.locator('#ob-cancel')).toBeDisabled();
      await unclip(page);
      await expect.soft(page.locator('#view')).toHaveScreenshot(['app', `outreach-${s.tag}.png`], OWN);

      await detail.locator('[data-item=oq-5] input[type=checkbox]').check();
      await expect(page.locator('#ob-cancel')).toHaveText('ยกเลิกที่เลือก (1)');
      await page.locator('#ob-cancel').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });

    test('templates page: list, filters, editor, preview and validation', async ({ page }) => {
      await page.goto(`${APP}/templates`);
      const cards = page.locator('#tpl-list [data-tpl]');
      await expect(cards).toHaveCount(4, { timeout: 60_000 });
      await expect(page.locator('[data-tpl-scope]')).toHaveText(['ทั้งหมด 4', 'Bebeplay 3', 'Hosttail 1']);
      await expect(page.locator('[data-tpl=tpl-bebe-1]')).toContainText('ใช้ส่งแล้ว 2 ชุด');
      await expect(page.locator('[data-tpl=tpl-bebe-3]')).toContainText('ยังไม่เคยใช้ส่ง');
      await expect(page.locator('[data-tpl=tpl-bebe-3] [data-aud]')).toHaveText(['ลูกค้าใหม่']);
      await settle(page);
      await unclip(page);
      await expect.soft(page.locator('#view')).toHaveScreenshot(['app', `templates-${s.tag}.png`], OWN);

      // ตัวกรอง
      await page.locator('[data-tpl-scope=hosttail]').click();
      await expect(cards).toHaveCount(1);
      await page.locator('[data-tpl-scope=all]').click();
      await page.locator('[data-aud-filter=new_lead]').click();
      await expect(cards).toHaveCount(2);
      await page.locator('[data-aud-filter=all]').click();
      await page.locator('#tpl-status').selectOption('inactive');
      await expect(cards).toHaveCount(1);
      await page.locator('#tpl-status').selectOption('all');
      await page.locator('#tpl-q').fill('ทาสแมว');
      await expect(cards).toHaveCount(1);
      await page.locator('#tpl-q').fill('ไม่มีคำนี้');
      await expect(page.locator('#tpl-list .empty')).toHaveText('ไม่มี template ที่ตรงกับตัวกรอง');
      await page.locator('#tpl-q').fill('');

      // แก้ template: ถูกใช้ที่ไหน, แทรกตัวแปรที่ cursor, ตัวอย่างลูกค้าเก่า/ใหม่, ตัวแปรที่ไม่รู้จัก
      await page.locator('[data-tpl=tpl-bebe-1]').click();
      await expect(page.locator('#tpl-form')).toBeVisible();
      await expect(page.locator('#tpl-form h2')).toHaveText('แก้ไข template');
      await expect(page.locator('#tpl-name')).toHaveValue('ทักลูกค้าเก่า 6 เดือน');
      await expect(page.locator('#tpl-usage')).toContainText('ส่งเป็นชุดแล้ว 2 ชุด');
      await expect(page.locator('#tpl-usage')).toContainText('ยังไม่ได้เป็นค่าเริ่มต้นของกลุ่ม RFM ใด');
      await page.locator('#tpl-body').fill('สวัสดี  ครับ');
      await page.locator('#tpl-body').evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7));
      await page.locator('[data-tpl-var="{ชื่อ}"]').click();
      await expect(page.locator('#tpl-body')).toHaveValue('สวัสดี {ชื่อ} ครับ');
      await page.locator('#tpl-body').fill('ชอบ {สินค้าล่าสุด} จาก {โฆษณา}');
      await expect(page.locator('#tpl-preview .tpl-bubble')).toContainText('เตียงนอนเด็กรุ่นคลาสสิก');
      await expect(page.locator('#tpl-preview .tpl-bubble')).not.toContainText('VDO');
      await page.locator('[data-tpl-view=new_lead]').click();
      await expect(page.locator('#tpl-preview .tpl-bubble')).toContainText('VDO น้องอคิณ');
      await expect(page.locator('#tpl-preview .tpl-bubble')).not.toContainText('เตียง');
      await page.locator('#tpl-body').fill('สวัสดี {ชื่อ} จาก {ร้าน} {ส่วนลด}');
      await expect(page.locator('#tpl-preview')).toContainText('ไม่รู้จักตัวแปร {ส่วนลด}');
      if (s.tag === 'mobile') {
        await expect.soft(page.locator('#tpl-form')).toHaveScreenshot(['app', 'templates-sheet-mobile.png'], OWN);
      }

      if (s.tag === 'desktop') {
        // แก้ค้างแล้วกดการ์ดอื่น → เตือน (มือถือแผงแก้ไขเป็น sheet ทับรายการ กดการ์ดอื่นไม่ได้)
        await page.locator('[data-tpl=tpl-host-1]').click();
        await expect(page.locator('#tpl-dirty')).toBeVisible();
        await page.locator('#tpl-keep').click();
        await expect(page.locator('#tpl-dirty')).toHaveCount(0);
        await expect(page.locator('#tpl-name')).toHaveValue('ทักลูกค้าเก่า 6 เดือน');
        await page.locator('[data-tpl=tpl-host-1]').click();
        await page.locator('#tpl-discard').click();
        await expect(page.locator('#tpl-name')).toHaveValue('ทาสแมวกลับมาซื้อ');
        await expect(page.locator('[data-tpl=tpl-host-1]')).toHaveAttribute('aria-pressed', 'true');
      } else {
        await page.locator('#tpl-cancel').click();
        await expect(page.locator('#tpl-form')).toBeHidden();
      }

      // สร้างใหม่: ตรวจชื่อ / กลุ่ม แล้วบันทึก (fixture ไม่เขียน)
      await page.locator('#tpl-new').click();
      await expect(page.locator('#tpl-form h2')).toHaveText('สร้าง template ใหม่');
      await expect(page.locator('#tpl-usage')).toHaveCount(0);
      await page.locator('#tpl-body').fill('ทดสอบ');
      await page.locator('#tpl-save').click();
      await expect(page.locator('#tpl-form .login-err')).toHaveText('ใส่ชื่อ template');
      await page.locator('#tpl-name').fill('ทดสอบ');
      await page.locator('[data-tpl-aud=customer]').uncheck();
      await page.locator('[data-tpl-aud=new_lead]').uncheck();
      await page.locator('#tpl-save').click();
      await expect(page.locator('#tpl-form .login-err')).toHaveText('เลือกอย่างน้อย 1 กลุ่ม');
      await page.locator('[data-tpl-aud=new_lead]').check();
      await page.locator('#tpl-save').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });

    test('setup worker tab: banner, stats, worker cards and settings', async ({ page }) => {
      await page.goto(`${APP}/setup?tab=worker`);
      await expect(page.locator('#wk-stats')).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('#setup-tab-worker')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#wk-banner')).toContainText('โหมดทดสอบเปิดอยู่ · ข้อความทุกอันส่งไปห้องทดสอบ Dev MPD');
      await expect(page.locator('#wk-stats .wk-stat b')).toHaveText(['1', '1', '2', '14 / ไม่จำกัด']);
      await expect(page.locator('#wk-panel .panel-h h2')).toHaveText(['เครื่องที่ส่งข้อความ', 'ตั้งค่าการส่ง']);
      await expect(page.locator('[data-worker=office-pc-1]')).toContainText('ออนไลน์');
      await expect(page.locator('[data-worker=office-pc-1] .badge')).toHaveText('กำลังทำงาน');
      await expect(page.locator('[data-worker=vercel] [data-role]')).toHaveText('ตัวหลัก');
      await expect(page.locator('[data-worker=office-pc-1] [data-role]')).toHaveText('ตัวสำรอง');
      await expect(page.locator('[data-worker=vercel] [data-act=primary]')).toHaveCount(0);
      await settle(page);
      await unclip(page);
      await expect.soft(page.locator('#view')).toHaveScreenshot(['app', `setup-worker-${s.tag}.png`], OWN);
      await page.locator('[data-worker=office-pc-1] [data-act=primary]').click();
      await expect(page.locator('[data-worker=office-pc-1] [data-act=primary]')).toHaveText('ยืนยัน: ให้ office-pc-1 ส่งข้อความแทนตัวอื่น');
      await page.locator('[data-worker=office-pc-1] [data-act=primary]').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
      await expect(page.locator('#wk-interval')).toHaveValue('60');
      await expect(page.locator('#wk-test')).toBeChecked();
      await expect(page.locator('#wk-dirty')).toHaveCount(0);
      await expect(page.locator('#wk-rooms [data-room]')).toHaveText(['Dev MPD · LINE · bebeplayspace (900001) ✕']);
      await page.locator('#wk-room-q').fill('Dev');
      await page.locator('#wk-room-search button').click();
      await expect(page.locator('[data-room-result]')).toHaveCount(2);
      await page.locator('[data-room-result="900002"] button').click();
      await expect(page.locator('#wk-rooms [data-room]')).toHaveCount(2);
      await expect(page.locator('#wk-dirty')).toHaveText('ยังไม่ได้บันทึก 1 รายการ');
      await page.locator('#wk-interval').fill('3');
      await expect(page.locator('#wk-dirty')).toHaveText('ยังไม่ได้บันทึก 2 รายการ');
      await page.locator('#wk-save').click();
      await expect(page.locator('#wk-panel .login-err')).toContainText('5–3600');
      await page.locator('#wk-interval').fill('90');
      await page.locator('#wk-save').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });
  });
}
