import { expect, test } from '@playwright/test';
import { expectAllBrands, pinAllBrands } from './brand-pin';

// มือถือ 390px: ทุกหน้าต้องไม่เลื่อนแนวนอนทั้งหน้า (ตารางเลื่อนในกล่องของตัวเองได้), ปุ่มบน topbar อยู่แถวเดียว,
// แถวชิปสถานะไม่ตัดหลายบรรทัด และปุ่ม/ช่องกรอกที่แตะได้สูงอย่างน้อย 44px
const APP = 'http://127.0.0.1:3100';
const PAGES = ['/leads', '/mine', '/mine?tab=new', '/pool', '/rfm', '/outreach', '/campaigns/bebeplay', '/campaigns/hosttail', '/dashboard', '/setup', '/setup?tab=campaigns', '/setup?tab=worker', '/templates', '/ad-posts'];

test.use({ viewport: { width: 390, height: 844 } });
// เมนูครบทุกแบรนด์ (10 เมนู) — ตัวสลับแบรนด์ที่ 390px ตรวจเพิ่มใน brand-switch.spec.ts
test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const path of PAGES) {
  test(`fits a 390px phone: ${path}`, async ({ page }) => {
    await page.goto(`${APP}${path}`);
    // ลูกแรกของ #view บน /leads คือกล่องการ์ดช่วงวันที่ ซึ่งมือถือซ่อนไว้ (อยู่ในแผ่นตัวกรอง) — รอลูกแรกที่แสดงผล
    await expect(page.locator('#view > *:visible').first()).toBeVisible({ timeout: 60_000 });
    await expectAllBrands(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const m = await page.evaluate(() => {
      const main = document.querySelector('.main') as HTMLElement;
      const topbar = document.querySelector('.topbar') as HTMLElement;
      const chipRow = document.querySelector('.chip-row');
      // ชิปที่มี 0 รายการถูกซ่อนบนมือถือ — นับเฉพาะชิปที่แสดง
      const chipTops = new Set(Array.from(chipRow?.children ?? []).filter((c) => (c as HTMLElement).offsetParent !== null).map((c) => Math.round(c.getBoundingClientRect().top)));
      const small = Array.from(document.querySelectorAll<HTMLElement>('.topbar .btn, .topbar .icon-btn, .topbar .select, #view .btn:not(.sm), #view .select, #view .input:not([type=checkbox]), #view .search'))
        .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height < 44)
        .map((el) => `${el.tagName}.${el.className}#${el.id} ${Math.round(el.getBoundingClientRect().height)}px`);
      return {
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        mainOverflow: main.scrollWidth - main.clientWidth,
        topbarHeight: topbar.getBoundingClientRect().height,
        chipLines: chipRow ? chipTops.size : 1,
        small,
      };
    });
    expect(m.pageOverflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
    expect(m.mainOverflow, 'content scrolls sideways').toBeLessThanOrEqual(0);
    expect(m.topbarHeight, 'topbar wraps onto a second line').toBeLessThanOrEqual(72);
    expect(m.chipLines, 'status chips wrap').toBe(1);
    expect(m.small, 'touch targets under 44px').toEqual([]);
  });
}

// หน้าที่เซลล์ใช้บนมือถือ: รายการลูกค้าเป็นการ์ดเต็มความกว้างจอ (ไม่เลื่อนข้าง), ตัวกรองรองอยู่ในแผ่นตัวกรอง, รายการเริ่มในครึ่งจอบน
for (const [path, btn, field] of [['/leads', '#filter-btn', '#sort-sel'], ['/mine', '#base-filter-btn', '#base-sort']] as const) {
  test(`customer cards and the filter sheet: ${path}`, async ({ page }) => {
    await page.goto(`${APP}${path}`);
    await expect(page.locator('#view tbody tr').first()).toBeVisible({ timeout: 60_000 });
    const m = await page.evaluate(() => {
      const wrap = document.querySelector('#view .table-wrap') as HTMLElement;
      const rows = Array.from(document.querySelectorAll<HTMLElement>('#view tbody tr')).map((r) => r.getBoundingClientRect());
      const last = document.querySelector('#view tbody tr')?.lastElementChild as HTMLElement; // ปุ่มดำเนินการของแถวแรก
      return {
        listTop: wrap.getBoundingClientRect().top,
        sideScroll: wrap.scrollWidth - wrap.clientWidth,
        rowLeft: Math.min(...rows.map((r) => r.left)),
        rowRight: Math.max(...rows.map((r) => r.right)),
        actionRight: last.getBoundingClientRect().right,
      };
    });
    expect(m.listTop, 'customer list starts in the top half of the screen').toBeLessThan(300);
    expect(m.sideScroll, 'customer list scrolls sideways').toBeLessThanOrEqual(0);
    expect(m.rowLeft).toBeGreaterThanOrEqual(0);
    expect(m.rowRight, 'a card is wider than the screen').toBeLessThanOrEqual(390);
    expect(m.actionRight, 'row action is off screen').toBeLessThanOrEqual(390);

    await expect(page.locator(field)).toBeHidden();
    await page.locator(btn).click();
    const sheet = page.locator('#filter-sheet .modal');
    await expect(sheet.locator(field)).toBeVisible();
    await expect(page.locator(field)).toHaveCount(1); // ช่องกรอกมีชุดเดียว (ย้ายเข้าแผ่น ไม่ได้สร้างซ้ำ)
    const box = await sheet.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844).toBe(true);
    await page.locator('#filter-done').click();
    await expect(page.locator('#filter-sheet')).toHaveCount(0);
    await expect(page.locator(field)).toBeHidden();
  });
}

test('the filter button shows how many filters are on and the sheet clears them', async ({ page }) => {
  await page.goto(`${APP}/mine`);
  await expect(page.locator('#view tbody tr').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#base-filter-btn .count')).toHaveCount(0);
  await page.locator('#base-filter-btn').click();
  await page.locator('#base-dormant').selectOption('91-180');
  await page.locator('#filter-done').click();
  await expect(page.locator('#base-filter-btn .count')).toHaveText('1');
  await expect(page).toHaveURL(/dormant=91-180/);
  await page.locator('#base-filter-btn').click();
  await page.locator('#filter-clear').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#filter-sheet')).toHaveCount(0);
  await expect(page.locator('#base-filter-btn .count')).toHaveCount(0);
  await expect(page).toHaveURL(/\/mine$/);
});

// ปุ่มคัดลอกชื่อข้างชื่อลูกค้า (เฉพาะมือถือ): คัดลอกชื่อแชตไว้ค้นในแอป JST — เซลล์สลับไปแอป JST เอง
for (const path of ['/leads', '/mine'] as const) {
  test(`copy-name button on the customer card: ${path}`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${APP}${path}`);
    const row = page.locator('#view tbody tr').first();
    await expect(row).toBeVisible({ timeout: 60_000 });
    const btn = row.locator('.copy-name');
    await expect(btn).toBeVisible();
    const text = await btn.getAttribute('data-copy');
    expect(text).toBeTruthy();
    const m = await btn.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const name = el.parentElement!.querySelector('.cust-name')!.getBoundingClientRect();
      return {
        right: r.right,
        tap: r.height - 2 * parseFloat(getComputedStyle(el, '::after').top), // พื้นที่แตะรวม ::after
        offLine: Math.abs((r.top + r.bottom) / 2 - (name.top + name.bottom) / 2),
      };
    });
    expect(m.right, 'copy button is off screen').toBeLessThanOrEqual(390);
    expect(m.tap, 'copy button tap area').toBeGreaterThanOrEqual(44);
    expect(m.offLine, 'copy button is not on the name line').toBeLessThanOrEqual(4);
    await btn.click();
    await expect(page.locator('#toast')).toContainText(`คัดลอก "${text}" แล้ว`);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    await expect(page.locator('#modal-root > *')).toHaveCount(0); // ไม่เปิด popup ลูกค้า
  });
}

test('the copy-name button is for phones only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${APP}/leads`);
  await expect(page.locator('#view tbody tr').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#view .copy-name').first()).toBeHidden();
});

test('menu drawer opens and lists every page without scrolling sideways', async ({ page }) => {
  await page.goto(`${APP}/leads`);
  await expect(page.locator('#view tbody tr').first()).toBeVisible({ timeout: 60_000 });
  await page.locator('#menu-btn').click();
  await expect(page.locator('#sidebar')).toHaveClass(/\bopen\b/);
  const items = page.locator('#sidebar .nav-item');
  await expect(items).toHaveCount(11);
  for (const h of await items.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
  const sb = await page.locator('#sidebar').evaluate((el) => ({ w: el.getBoundingClientRect().width, over: el.scrollWidth - el.clientWidth }));
  expect(sb.w).toBeLessThanOrEqual(300);
  expect(sb.over).toBeLessThanOrEqual(0);
});
