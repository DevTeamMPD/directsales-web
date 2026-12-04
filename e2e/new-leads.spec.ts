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
