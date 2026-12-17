import { expect, test } from '@playwright/test';
import { pinAllBrands } from './brand-pin';

// โพสต์โฆษณา → สินค้า (แผน 2): ป้ายหมวด › รุ่น + แคมเปญในแท็บลูกค้าใหม่, ตัวกรองสินค้า, หน้า /ad-posts
// โหมด fixture: Dev MPD หัวหน้า · ห้อง/โพสต์จาก lib/fixtures/newLeads.ts + adPosts.ts
const APP = 'http://127.0.0.1:3100';

test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`new-lead tab: product segment, campaign and the product filter (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/mine?tab=new`);
    await expect(page.locator('.nl-cards tbody tr')).toHaveCount(5, { timeout: 60_000 });
    const mild = page.locator('.nl-cards tbody tr', { hasText: 'Mild Ch.' });
    await expect(mild.locator('.seg-tag')).toHaveText('Baby Fence › HugBear');
    await expect(mild.locator('.nl-camp')).toHaveText('แคมเปญ: Message-fbads&bebeplay-fence-hugbear');
    await expect(mild.locator('.nl-first')).toHaveText('แอดแรก: VDO3');
    // ชื่อแอดซ้ำหลายแคมเปญ: ไม่เดา
    await expect(page.locator('.nl-cards tbody tr', { hasText: 'Ploy P.' }).locator('.nl-camp')).toHaveText('แคมเปญ: ระบุไม่ได้');

    if (size.tag === 'mobile') await page.locator('#nl-filter-btn').click();
    await page.locator('#nl-category').selectOption('Baby Fence (คอกกั้นเด็ก)');
    if (size.tag === 'mobile') {
      await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
      await expect(page.locator('#nl-filter-btn .count')).toHaveText('1');
    }
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Mild Ch.', 'คุณแพรวา']);
    if (size.tag === 'mobile') await page.locator('#nl-filter-btn').click();
    await page.locator('#nl-category').selectOption('none');
    if (size.tag === 'mobile') await page.getByRole('button', { name: /ดูลูกค้า/ }).click();
    await expect(page.locator('.nl-cards .cust-name')).toHaveText(['Nok Natcha', 'แม่น้องข้าวปั้น', 'Ploy P.']);
  });
}

test('ad posts page (own menu item, not in settings): unset first, filters, segment list, no write in fixture mode', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${APP}/setup`);
  await expect(page.locator('.settings')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.settings')).not.toContainText('โพสต์โฆษณา');
  await page.locator('#nav-ad-posts').click();
  await expect(page).toHaveURL(/\/ad-posts$/);
  await expect(page.locator('#nav-ad-posts')).toHaveClass(/active/);
  await expect(page.locator('.ap-cards tbody tr')).toHaveCount(2, { timeout: 60_000 }); // ค่าเริ่ม = ยังไม่ระบุ
  await expect(page.locator('#ap-count')).toHaveText('2 โพสต์');
  await page.locator('#ap-status').selectOption('');
  await expect(page.locator('#ap-count')).toHaveText('7 โพสต์');
  await page.locator('#ap-category').selectOption('Pet Fence (คอกสัตว์เลี้ยง)');
  await expect(page.locator('.ap-cards tbody tr')).toHaveCount(1);
  await expect(page.locator('.ap-cards .ad-title')).toContainText('แมวคุณปัง');
  await page.locator('#ap-category').selectOption('');
  await page.locator('#ap-q').fill('ปอม');
  await expect(page.locator('.ap-cards tbody tr')).toHaveCount(1);
  const row = page.locator('.ap-cards tbody tr').first();
  await expect(row.locator('.c-camp')).toContainText('ระบุไม่ได้');
  const save = row.locator('[data-ap="save"]');
  await expect(save).toBeDisabled();
  await row.locator('select').selectOption({ label: 'Pet Mat' });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('โหมด fixture: ไม่ได้บันทึกลง Supabase')).toBeVisible();
  await expect(page.locator('#seg-list [data-seg]').first()).toHaveText('Baby Fence (0)');
});
