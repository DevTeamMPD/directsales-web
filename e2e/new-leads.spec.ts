import { expect, test } from '@playwright/test';
import { expectAllBrands, pinAllBrands } from './brand-pin';

// แท็บ "ลูกค้าใหม่" ใน /mine (โหมด fixture: Dev MPD หัวหน้า, ข้อมูลจาก lib/fixtures/newLeads.ts)
const APP = 'http://127.0.0.1:3100';

test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead tab: clock chips and owner filter (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/mine?tab=new`);
    await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
    await expectAllBrands(page);
    await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);
    // urgent ก่อน: Mild Ch. (เหลือ 18 ชม.) แล้ว Nok (38 ชม.) → open → LINE → หลุดกรอบ
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Mild Ch.', 'Nok Natcha', 'คุณแพรวา', 'แม่น้องข้าวปั้น', 'Ploy P.']);
    await expect(page.locator('.nl-cards tbody tr').first().locator('.nl-win')).toHaveText('เหลือ 18 ชม.');
    await expect(page.locator('#nl-chips [data-win="urgent"] .count')).toHaveText('2');

    await page.locator('#nl-chips [data-win="expired"]').click();
    await expect(page.locator('#nl-chips [data-win="expired"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Ploy P.']);
    await page.locator('#nl-chips [data-win="expired"]').click();
    await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);

    // หัวหน้า: ไม่มี tag (มือถือ: ตัวกรองเจ้าของอยู่ในแผ่นตัวกรอง)
    if (size.tag === 'mobile') {
      await expect(page.locator('#nl-owner')).toBeHidden();
      await page.locator('#nl-filter-btn').click();
    }
    await page.locator('#nl-owner').selectOption('none');
    if (size.tag === 'mobile') {
      await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
      await expect(page.locator('#filter-sheet')).toHaveCount(0);
      await expect(page.locator('#nl-filter-btn .count')).toHaveText('1');
    }
    // Jenny (FB ทักเมื่อ 160 ชม. → เหลือ 8 ชม.) ก่อน Bew (10 ชม. → เหลือ 158 ชม.)
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Jenny Kh.', 'Bew Siri']);

    // กลับแท็บลูกค้าเก่า: URL ไม่มี tab
    await page.locator('#mine-tabs [data-tab="old"]').click();
    await expect(page).toHaveURL(/\/mine$/);
    await expect(page.locator('#mine-tabs [data-tab="old"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.base-cards')).toBeVisible();
  });
}

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead tab: deal stage pill, Hot chip and stage select (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/mine?tab=new`);
    await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
    await expectAllBrands(page);
    const rows = page.locator('.nl-cards tbody tr');
    const names = page.locator('.nl-cards .cust-name');
    await expect(rows).toHaveCount(5);

    // ป้ายสถานะดีล: Mild Ch. = hot_cfแล้วรอชำระ · ห้องไม่มีสถานะ: จอกว้าง "—" / มือถือไม่แสดง
    const mild = rows.filter({ hasText: 'Mild Ch.' });
    await expect(mild.locator('.stage-pill')).toBeVisible();
    await expect(mild.locator('.stage-pill')).toHaveText('Hot');
    await expect(mild.locator('.nl-stage .sub')).toHaveText('cfแล้วรอชำระ');
    await expect(rows.filter({ hasText: 'คุณแพรวา' }).locator('.stage-pill.warm')).toHaveText('Warm');
    await expect(rows.filter({ hasText: 'Ploy P.' }).locator('.stage-pill.cold')).toHaveText('Cold');
    const nok = rows.filter({ hasText: 'Nok Natcha' }).locator('td.c-stage');
    await expect(nok.locator('.stage-pill')).toHaveCount(0);
    if (size.tag === 'desktop') await expect(nok).toHaveText('—');
    else await expect(nok).toHaveClass(/m-off/); // มือถือ: เซลล์ซ่อน (ไม่มีแถวว่างในการ์ด)

    // ชิป Hot (Dev MPD มี 1 ห้อง) → เฉพาะห้อง hot · กรองร่วมกับชิปเวลาตอบ
    const hot = page.locator('#nl-chips [data-stage="hot"]');
    await expect(hot.locator('.count')).toHaveText('1');
    await hot.click();
    await expect(hot).toHaveAttribute('aria-pressed', 'true');
    await expect(names).toHaveText(['Mild Ch.']);
    await expect(page.locator('#nl-stage')).toHaveValue('hot');
    if (size.tag === 'mobile') await expect(page.locator('#nl-filter-btn .count')).toHaveText('1');
    await page.locator('#nl-chips [data-win="expired"]').click();
    await expect(page.locator('.nl-cards td.empty')).toHaveText('ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง');
    await page.locator('#nl-chips [data-win="expired"]').click();
    await expect(names).toHaveText(['Mild Ch.']);
    await hot.click();
    await expect(hot).toHaveAttribute('aria-pressed', 'false');
    await expect(rows).toHaveCount(5);

    // ช่องเลือกสถานะดีล (มือถือ: ในแผ่นตัวกรอง) ใช้ state เดียวกับชิป
    if (size.tag === 'mobile') {
      await expect(page.locator('#nl-stage')).toBeHidden();
      await page.locator('#nl-filter-btn').click();
    }
    await page.locator('#nl-stage').selectOption('none');
    if (size.tag === 'mobile') {
      await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
      await expect(page.locator('#filter-sheet')).toHaveCount(0);
      await expect(page.locator('#nl-filter-btn .count')).toHaveText('1');
    }
    await expect(names).toHaveText(['Nok Natcha', 'แม่น้องข้าวปั้น']);
    await expect(hot).toHaveAttribute('aria-pressed', 'false');
    await hot.click();
    await expect(names).toHaveText(['Mild Ch.']);
    await expect(page.locator('#nl-stage')).toHaveValue('hot');

    // หัวหน้า ทั้งทีม: Hot = Mild Ch. + Bew Siri (ห้องไม่มี tag)
    if (size.tag === 'mobile') await page.locator('#nl-filter-btn').click();
    await page.locator('#nl-owner').selectOption('all');
    if (size.tag === 'mobile') {
      await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
      await expect(page.locator('#nl-filter-btn .count')).toHaveText('2');
    }
    await expect(hot.locator('.count')).toHaveText('2');
    await expect(names).toHaveText(['Mild Ch.', 'Bew Siri']);
  });
}

test('urgent count on the new-lead tab, hidden for an empty scope', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${APP}/mine`);
  await expect(page.locator('#mine-tabs [data-tab="old"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
  await expectAllBrands(page);
  // Dev MPD (ของฉัน): Mild Ch. + Nok Natcha เหลือเวลาตอบ ≤ 2 วัน
  await expect(page.locator('#mine-new-urgent')).toHaveText('2');
  await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveText('ลูกค้าใหม่2');
  // แบรนด์ Hosttail: ห้องของ Dev MPD เป็น Bebeplay ทั้งหมด → ไม่มีตัวเลข
  await page.locator('.brand-switch [data-brand-pick="hosttail"]').click();
  await expect(page.locator('#mine-new-urgent')).toHaveCount(0);
});

test('switching tabs keeps the old tab filters in the URL', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${APP}/mine?dormant=91-180`);
  await expect(page.locator('#base-dormant')).toHaveValue('91-180', { timeout: 60_000 });
  await page.locator('#mine-tabs [data-tab="new"]').click();
  await expect(page).toHaveURL(/\/mine\?dormant=91-180&tab=new$/);
  await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5);
  await page.locator('#mine-tabs [data-tab="old"]').click();
  await expect(page).toHaveURL(/\/mine\?dormant=91-180$/);
  await expect(page.locator('#base-dormant')).toHaveValue('91-180');
});

test('the sidebar "my customers" link goes back to the old tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${APP}/mine?tab=new`);
  await expect(page.locator('#mine-tabs [data-tab="new"]')).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 });
  await expect(page.locator('.nl-cards')).toBeVisible();
  await page.locator('#nav a[data-route="mine"]').click();
  await expect(page).toHaveURL(/\/mine$/);
  await expect(page.locator('#mine-tabs [data-tab="old"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.base-cards')).toBeVisible();
  await expect(page.locator('.nl-cards')).toHaveCount(0);
});

// ---------- การติดตามลูกค้าใหม่ (spec 2026-12-04-new-leads-follow-up) ----------
// ข้อมูลตัวอย่าง: แพรวา นัดวันนี้ · Mild กำลังติดตาม (มีแถวที่ worker ส่ง) · Nok รอส่ง · แม่น้องข้าวปั้น / Ploy ยังไม่ติดต่อ
type Page = import('@playwright/test').Page;
const nlRow = (page: Page, ms: number) => page.locator(`.nl-cards tbody tr[data-ms="${ms}"]`);
const nlNames = (page: Page) => page.locator('.nl-cards .cust-name');

async function openNewTab(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize({ width: size.width, height: size.height });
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

    if (size.tag === 'mobile') {
      // การ์ดมือถือ: ปุ่ม บันทึก / ส่งข้อความ ≥ 44px · แถวชิปแถวเดียว (เลื่อนข้าง) · หน้าไม่เลื่อนแนวนอน
      for (const sel of ['[data-nl-log]', '[data-nl-send]']) {
        const box = await nlRow(page, 990001).locator(sel).boundingBox();
        expect(box?.height ?? 0, `${sel} tap height`).toBeGreaterThanOrEqual(44);
      }
      const m = await page.evaluate(() => {
        const row = document.querySelector('#nl-chips') as HTMLElement;
        const tops = new Set(Array.from(row.children).filter((c) => (c as HTMLElement).offsetParent !== null)
          .map((c) => Math.round(c.getBoundingClientRect().top)));
        return { lines: tops.size, overflowX: getComputedStyle(row).overflowX, pageOverflow: document.documentElement.scrollWidth - window.innerWidth };
      });
      expect(m.lines, 'chip row wraps').toBe(1);
      expect(m.overflowX, 'chip row scrolls sideways').toBe('auto');
      expect(m.pageOverflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
      // สถานะดีลอยู่ใต้สถานะติดตาม เหนือช่องทาง
      const top = async (cell: string) => (await nlRow(page, 990001).locator(cell).boundingBox())?.y ?? 0;
      const [followY, stageY, chY] = [await top('td.c-follow'), await top('td.c-stage'), await top('td.c-ch')];
      expect(stageY).toBeGreaterThan(followY);
      expect(chY).toBeGreaterThan(stageY);
      // ปุ่มคัดลอกชื่อ (มือถือ) ไม่เปิดประวัติ
      await nlRow(page, 990003).locator('.copy-name').click();
      await expect(page.locator('#toast')).toContainText('คัดลอก');
      await expect(page.locator('#nl-history')).toHaveCount(0);
    }
    // ช่องเลือก / ที่ว่างในช่องปุ่มไม่เปิดประวัติ
    await nlRow(page, 990004).locator('td.c-act').click({ position: { x: 1, y: 1 } });
    await expect(page.locator('#nl-history')).toHaveCount(0);
    await page.locator('input[data-nl-sel="990004"]').check();
    await expect(page.locator('#sel-bar')).toContainText('เลือก 1 ห้อง');
    await expect(page.locator('#nl-history')).toHaveCount(0);
    await page.locator('input[data-nl-sel="990004"]').uncheck();
    await expect(page.locator('#sel-bar')).toHaveCount(0);

    // บันทึก Nok: รอติดต่อ ไม่ใส่วัน → เตือน · ใส่วันนี้ → บันทึก (ในหน่วยความจำ)
    await nlRow(page, 990003).locator('[data-nl-log]').click();
    await expect(page.locator('#nl-log-form')).toBeVisible();
    await expect(page.locator('#nl-history')).toHaveCount(0);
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
    await expect(nlRow(page, 990003).locator('.nl-last')).toContainText('ติดต่อล่าสุด: Dev MPD');
    // จำนวนบนชิปอัปเดตหลังบันทึก: ยังไม่ได้ตาม 3 → 2 · นัดวันนี้ 1 → 2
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
    await expect(page.locator('#nl-history .timeline li').first()).toContainText('ส่งอัตโนมัติ');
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
  await expect(page.locator('#nl-history')).toHaveCount(0);
  await expect(page.locator('#nl-send-brand')).toHaveValue('bebeplay');
  await expect(page.locator('#nl-send-template')).toHaveValue('');
  // audience: template ลูกค้าเก่าอย่างเดียว (tpl-bebe-2 ปิดใช้, tpl-host-1 คนละแบรนด์) ไม่อยู่ · tpl-bebe-3 = ลูกค้าใหม่อย่างเดียว
  await expect(page.locator('#nl-send-template option')).toHaveText(['พิมพ์ข้อความเอง', 'ทักลูกค้าเก่า 6 เดือน', 'ทักลูกค้าจากโฆษณา']);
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
    for (const ms of [990005, 990003, 990004]) await page.locator(`input[data-nl-sel="${ms}"]`).check();
    await expect(page.locator('#sel-bar')).toContainText('เลือก 3 ห้อง');
    await expect(page.locator('#sel-send')).toBeEnabled();
    await page.locator('#sel-send').click();
    await page.locator('#nl-send-text').fill('สวัสดีค่ะ {ชื่อ}');
    // Ploy ทักมาเกิน 7 วัน (FB) · Nok มีข้อความรอส่ง · แม่น้องข้าวปั้น (LINE) ส่งได้
    await expect(page.locator('#nl-send-summary')).toHaveText('จะส่ง 1 ห้อง · ข้าม 2 ห้อง');
    await expect(page.locator('#nl-skip-list [data-skip="990005"]')).toContainText('Ploy P.');
    await expect(page.locator('#nl-skip-list [data-skip="990005"]')).toContainText('เลยกรอบส่งของ Meta (ลูกค้าทักเกิน 7 วัน)');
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
