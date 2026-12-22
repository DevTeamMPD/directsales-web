import { describe, expect, it } from 'vitest';
import data from '@/lib/server/productCatalog.json';
import { ageMonths, briefCount, fitsAge, matchProduct, modelTokens, nameSimilarity, productBrief, searchCatalog, type CatalogProduct } from './productCatalog';

const P = (over: Partial<CatalogProduct>): CatalogProduct => ({ brand: 'bebeplay', name: 'x', desc: '', age: 'ได้ทุกวัย', ageMin: null, ageMax: null, url: '', ...over });
const cat: CatalogProduct[] = [
  P({ name: 'bebeplay ที่กั้นเตียง รุ่น Little Home', desc: 'กันตก ปรับระดับได้' }),
  P({ name: 'bebeplay หมอนเด็กปรับรูปทรงศีรษะ รุ่น Little Puff', age: 'แรกเกิด - 12 เดือน', ageMin: 0, ageMax: 12, desc: 'ก'.repeat(400) }),
  P({ name: 'bebeplay เก้าอี้ทานข้าวเด็ก รุ่น Rocky', age: '6 เดือน - 3 ปี', ageMin: 6, ageMax: 36 }),
  P({ name: 'bebeplay จักรยานขาไถ รุ่น Zoom', age: '2 - 6 ปี', ageMin: 24, ageMax: 72 }),
  P({ name: 'bebeplay เปลไกวไฟฟ้า รุ่น Nola', age: 'แรกเกิดขึ้นไป', ageMin: 0, ageMax: null }),
  P({ brand: 'hosttail', name: 'Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle' }),
];

describe('product catalog', () => {
  it('modelTokens keeps model words and drops brand / generic / size words', () => {
    expect(modelTokens('Bebeplay ที่กั้นเตียง Super Safety รุ่น Little Home ขนาด 200 cm')).toEqual(['little', 'home']);
    expect(modelTokens('Hosttail กรง size S 65cm')).toEqual([]);
  });
  it('matchProduct needs a shared model name (or a near-identical name) and never guesses', () => {
    expect(matchProduct('Bebeplay ที่กั้นเตียง Super Safety รุ่น Little Home ขนาด 200 cm', cat)?.name).toBe('bebeplay ที่กั้นเตียง รุ่น Little Home');
    expect(matchProduct('Hosttail  เบาะสัตว์เลี้ยง รุ่น Twinkle สีทอง', cat)?.name).toBe('Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle');
    expect(matchProduct('bebecare warranty', cat)).toBeNull();
    expect(matchProduct('อะไหล่', cat)).toBeNull();
    expect(matchProduct('ที่กั้นเตียง รุ่น Other', cat)).toBeNull();
    expect(nameSimilarity('', 'x')).toBe(0);
  });
  it('ageMonths / fitsAge', () => {
    expect(ageMonths('2026-05-10', '2026-11-04')).toBe(5);
    expect(ageMonths('2024-11-04', '2026-11-04')).toBe(24);
    expect(ageMonths('2027-01-01', '2026-11-04')).toBeNull();
    expect(ageMonths(null, '2026-11-04')).toBeNull();
    expect(fitsAge(cat[2], 5)).toBe(false);
    expect(fitsAge(cat[2], 36)).toBe(true);
    expect(fitsAge(cat[4], 200)).toBe(true);
    expect(fitsAge(cat[0], 3)).toBe(true);
  });
  it('productBrief: owned (with outgrown note), age-fit products not owned (narrow range first), related respecting age and brand', () => {
    const b = productBrief(cat, 'bebeplay', {
      bought: ['bebeplay หมอนเด็กปรับรูปทรงศีรษะ รุ่น Little Puff สีขาว', 'อะไหล่'],
      alsoBought: ['จักรยานขาไถ รุ่น Zoom สีแดง', 'bebeplay เก้าอี้ทานข้าวเด็ก รุ่น Rocky สีเทา', 'Hosttail เบาะ รุ่น Twinkle'],
      childMonths: [14],
    });
    expect(b.owned).toEqual([{ name: 'bebeplay หมอนเด็กปรับรูปทรงศีรษะ รุ่น Little Puff', age: 'แรกเกิด - 12 เดือน', desc: `${'ก'.repeat(220)}…`, note: 'ลูกโตเกินช่วงวัยของสินค้านี้แล้ว' }]);
    expect(b.forAge.map((n) => n.name)).toEqual(['bebeplay เก้าอี้ทานข้าวเด็ก รุ่น Rocky', 'bebeplay เปลไกวไฟฟ้า รุ่น Nola']);
    expect(b.related.map((n) => n.name)).toEqual(['bebeplay เก้าอี้ทานข้าวเด็ก รุ่น Rocky']); // Zoom ไม่เหมาะกับ 14 เดือน, Twinkle คนละแบรนด์
    expect(b.answers?.map((n) => n.name)).toEqual(['bebeplay หมอนเด็กปรับรูปทรงศีรษะ รุ่น Little Puff']); // ไม่มีคำถาม: รายละเอียดเต็มของสินค้าที่ลูกค้ามี
    expect(b.answers?.[0].desc).toHaveLength(400);
    expect(briefCount(b)).toBe(3);
    const none = productBrief(cat, 'bebeplay', { bought: [], alsoBought: [], childMonths: [] });
    expect(none).toEqual({ owned: [], forAge: [], related: [] });
    expect(briefCount(null)).toBe(0);
  });
  it('searchCatalog finds the product a customer message talks about, and nothing for small talk', () => {
    const all = (data as CatalogProduct[]).filter((p) => p.brand === 'bebeplay');
    expect(searchCatalog(['ฝากถามเรื่องที่ชั่งน้ำหนักหน่อยค่ะ'], all)[0]?.name).toContain('เครื่องชั่งน้ำหนัก');
    expect(searchCatalog(['สวัสดีค่ะ ขอบคุณมากค่ะ', 'โอนแล้วนะคะ ส่งวันไหนคะ'], all)).toEqual([]);
    expect(searchCatalog([], all)).toEqual([]);
    expect(searchCatalog(['ที่ชั่งน้ำหนัก'], [])).toEqual([]);
    const b = productBrief(data as CatalogProduct[], 'bebeplay', { bought: [], alsoBought: [], childMonths: [], questions: ['ที่ชั่งน้ำหนักรับน้ำหนักได้เท่าไหร่คะ'] });
    expect(b.answers?.[0].name).toContain('เครื่องชั่งน้ำหนัก');
    expect(b.answers?.[0].desc).toContain('รองรับน้ำหนักได้ 50 กิโลกรัม');
  });
  it('the bundled catalog has both brands, unique names and sane age ranges', () => {
    const all = data as CatalogProduct[];
    expect(all.filter((p) => p.brand === 'bebeplay').length).toBeGreaterThan(100);
    expect(all.filter((p) => p.brand === 'hosttail').length).toBeGreaterThan(100);
    expect(new Set(all.map((p) => `${p.brand}|${p.name}`)).size).toBe(all.length);
    for (const p of all) {
      expect(p.name && p.age).toBeTruthy();
      expect(Array.from(p.desc).length).toBeLessThanOrEqual(2500);
      if (p.ageMax != null) expect(p.ageMax).toBeGreaterThan(p.ageMin ?? 0);
    }
    expect(matchProduct('Bebeplay ที่กั้นเตียง Super Safety รุ่น Little Home ขนาด 200 cm', all)?.name).toContain('Little Home');
    expect(matchProduct('Hosttail ทรายแมว  premium tofu รุ่น ph litter 10L', all)?.brand).toBe('hosttail');
  });
});
