import { expect, test } from '@playwright/test';
import { pinAllBrands } from './brand-pin';

// /rfm/settings (โหมด fixture: Dev MPD หัวหน้า) — แก้เกณฑ์ → ดูผล → บันทึก (fixture = toast) · เตือนก่อนออกเมื่อยังไม่บันทึก
const APP = 'http://127.0.0.1:3100';

test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`rfm settings: edit, preview, save (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/rfm`);
    await expect(page.locator('#page-title')).toHaveText('กลุ่มลูกค้า RFM', { timeout: 60_000 });
    await page.locator('#rfm-settings-link').click();
    await expect(page).toHaveURL(/\/rfm\/settings$/);
    await expect(page.locator('#page-title')).toHaveText('ตั้งค่า RFM');

    const rows = page.locator('#rfm-rules tbody tr[data-seg]');
    await expect(rows).toHaveCount(10);
    await expect(rows.last()).toContainText('ลูกค้าที่เหลือทั้งหมด');
    await expect(page.locator('#rfm-dirty')).toHaveText('ยังไม่มีการแก้');
    await expect(page.locator('#rfm-save')).toBeDisabled();

    // Warm 31–45, Cold 46–90
    const box = (label: string) => page.getByLabel(label, { exact: true });
    await box('Warm R ถึง').fill('45');
    await box('Cold R ตั้งแต่').fill('46');
    await expect(page.locator('#rfm-dirty')).toHaveText('แก้แล้ว 2 กลุ่ม ยังไม่บันทึก');
    await page.locator('#rfm-preview-btn').click();
    await expect(page.locator('#rfm-preview tbody tr')).toHaveCount(10);
    const total = async (col: number) =>
      (await page.locator(`#rfm-preview tbody td:nth-child(${col})`).allInnerTexts()).reduce((a, t) => a + Number(t.replace(/,/g, '')), 0);
    expect(await total(2)).toBe(await total(3)); // ย้ายกลุ่ม ไม่หาย
    await expect(page.locator('#rfm-preview #rfm-map')).toBeVisible();

    // ค่าผิด → แถว error, ปุ่มดูผล/บันทึกปิด · แก้กลับ → เปิด
    await box('Warm F ตั้งแต่').fill('0');
    await expect(page.locator('[data-err="Warm"]')).toHaveText('Warm: F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    await expect(page.locator('#rfm-save')).toBeDisabled();
    await expect(page.locator('#rfm-preview-btn')).toBeDisabled();
    await box('Warm F ตั้งแต่').fill('1');

    // พิมพ์ไม่เป็นตัวเลข (type=number ให้ value ว่าง) ต้องไม่กลายเป็น "ไม่จำกัด" เงียบ ๆ
    await box('Warm R ถึง').fill('');
    await box('Warm R ถึง').pressSequentially('45-');
    await expect(page.locator('[data-err="Warm"]')).toHaveText('Warm: R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่');
    await expect(page.locator('#rfm-save')).toBeDisabled();
    await box('Warm R ถึง').fill('45');
    await expect(page.locator('[data-err="Warm"]')).toHaveCount(0);
    await expect(page.locator('[data-err="Warm"]')).toHaveCount(0);
    await expect(page.locator('#rfm-preview-stale')).toHaveCount(0); // กลับเป็นค่าเดียวกับตอนดูผล

    // แนวทางของกลุ่ม · แก้หลังดูผล = ผลเก่า
    await page.locator('#rfm-rules tr[data-seg="Lost"] [data-guide]').click();
    await expect(page.locator('#rfm-guide')).toHaveAttribute('data-seg', 'Lost');
    await page.locator('#rfm-guide label.switch').click();
    await expect(page.locator('#rfm-no-outreach')).toBeChecked();
    await expect(page.locator('#rfm-dirty')).toHaveText('แก้แล้ว 3 กลุ่ม ยังไม่บันทึก');
    await expect(page.locator('#rfm-preview-stale')).toBeVisible();

    // บันทึก (fixture = toast เท่านั้น)
    await page.locator('#rfm-save').click();
    await expect(page.locator('.modal')).toContainText('แก้ 3 กลุ่ม: Warm, Cold, Lost');
    await page.locator('#rfm-save-ok').click();
    await expect(page.locator('#toast')).toHaveText('โหมด fixture: ไม่ได้บันทึกลง Supabase');

    // ยังไม่บันทึกแล้วกดเมนู = ถามก่อน · ไม่ยืนยัน = อยู่หน้าเดิม
    page.once('dialog', (d) => void d.dismiss());
    await page.locator('#rfm-back').click();
    await expect(page).toHaveURL(/\/rfm\/settings$/);
    // ยกเลิกการแก้ → ออกได้โดยไม่ถาม
    await page.locator('#rfm-reset').click();
    await expect(page.locator('#rfm-dirty')).toHaveText('ยังไม่มีการแก้');
    await page.locator('#rfm-back').click();
    await expect(page).toHaveURL(/\/rfm$/);

    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, 'page scrolls sideways').toBeLessThanOrEqual(0);
  });
}
