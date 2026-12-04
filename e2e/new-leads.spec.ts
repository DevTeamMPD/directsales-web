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
