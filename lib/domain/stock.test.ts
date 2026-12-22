import { describe, expect, it } from 'vitest';
import type { CatalogProduct, ProductBrief } from './productCatalog';
import { applyStockToBrief, buildStockIndex, stockInfo, stockLines, stockNote, stockOf, type StockRow } from './stock';

const P = (name: string): CatalogProduct => ({ brand: 'hosttail', name, desc: '', age: 'ได้ทุกวัย', ageMin: null, ageMax: null, url: '' });
const cat = [P('Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle'), P('Hosttail ห้องน้ำแมว รุ่น Dome'), P('Hosttail คอนโดแมว รุ่น Tower'), P('Hosttail ที่ลับเล็บ รุ่น Wave')];
const R = (name: string, qty: number, status: string | null): StockRow => ({ sku: name, name, qty, s30: 0, status });
const rows = [
  R('Hosttail  เบาะสัตว์เลี้ยง รุ่น Twinkle สีทอง', 0, 'Out'), R('Hosttail  เบาะสัตว์เลี้ยง รุ่น Twinkle สีเงิน', 40, 'Overstock'),
  R('Hosttail ห้องน้ำแมว รุ่น Dome สีขาว', 0, 'Out'), R('Hosttail ห้องน้ำแมว รุ่น Dome สีเทา', 0, 'Out'),
  R('Hosttail คอนโดแมว รุ่น Tower สีครีม', 2, 'Critical'), R('Hosttail คอนโดแมว รุ่น Tower สีเทา', 0, 'Out'),
  R('Hosttail ที่ลับเล็บ รุ่น Wave', 9, 'Healthy'), R('อะไหล่ล้อ', 0, 'Out'),
];

describe('stock for AI drafts', () => {
  it('stockInfo: out only when no variant is sellable; low when the sellable ones are Critical/Low; over when any is Overstock', () => {
    expect(stockInfo([R('a', 0, 'Out'), R('b', 0, null)])).toEqual({ state: 'out', qty: 0, variants: 2 });
    expect(stockInfo([R('a', 0, 'Out'), R('b', 2, 'Critical'), R('c', 1, 'Low')])).toEqual({ state: 'low', qty: 3, variants: 3 });
    expect(stockInfo([R('a', 5, 'Healthy'), R('b', 2, 'Low')]).state).toBe('ok');
    expect(stockInfo([R('a', 5, 'Overstock'), R('b', 2, 'Low')]).state).toBe('over');
    expect(stockInfo([]).state).toBe('out');
  });
  it('buildStockIndex / stockOf group colour and size variants under the catalog product, and return null when unknown', () => {
    const idx = buildStockIndex(rows, cat);
    expect(stockOf('Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle', idx, cat)).toEqual({ state: 'over', qty: 40, variants: 2 });
    expect(stockOf('Hosttail  เบาะสัตว์เลี้ยง รุ่น Twinkle สีทอง', idx, cat)?.state).toBe('over'); // สีทองหมด แต่ยังมีสีเงิน
    expect(stockOf('Hosttail ห้องน้ำแมว รุ่น Dome สีขาว', idx, cat)?.state).toBe('out');
    expect(stockOf('อะไหล่ล้อ', idx, cat)?.state).toBe('out'); // ไม่อยู่ในแคตตาล็อก: ใช้ชื่อตรงตัว
    expect(stockOf('สินค้าที่ไม่มีในสต็อก', idx, cat)).toBeNull();
    expect(stockNote(null)).toBe('');
    expect(stockNote({ state: 'low', qty: 1, variants: 1 })).toBe('');
    expect(stockNote({ state: 'over', qty: 9, variants: 1 })).toBe('มีของพร้อมส่งจำนวนมาก');
  });
  it('applyStockToBrief drops out-of-stock offers, pushes overstock first, keeps owned with a note, and summarises for the rep', () => {
    const idx = buildStockIndex(rows, cat);
    const n = (name: string, note?: string) => ({ name, age: 'ได้ทุกวัย', desc: 'd', ...(note ? { note } : {}) });
    const b: ProductBrief = {
      owned: [n('Hosttail ห้องน้ำแมว รุ่น Dome', 'เดิม')],
      forAge: [n('Hosttail ที่ลับเล็บ รุ่น Wave'), n('Hosttail ห้องน้ำแมว รุ่น Dome'), n('Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle')],
      related: [n('Hosttail คอนโดแมว รุ่น Tower'), n('ไม่รู้จัก')],
    };
    const { brief, summary } = applyStockToBrief(b, idx, cat);
    expect(brief.owned[0].note).toBe('เดิม · ของหมดสต็อก — ห้ามชวนซื้อซ้ำตัวนี้');
    expect(brief.forAge.map((x) => x.name)).toEqual(['Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle', 'Hosttail ที่ลับเล็บ รุ่น Wave']);
    expect(brief.forAge[0].note).toBe('มีของพร้อมส่งจำนวนมาก');
    expect(brief.forAge[1].note).toBeUndefined();
    expect(brief.related.map((x) => x.name)).toEqual(['Hosttail คอนโดแมว รุ่น Tower', 'ไม่รู้จัก']); // ไม่รู้สต็อก = ไม่ตัด
    expect(summary).toEqual({ removed: ['Hosttail ห้องน้ำแมว รุ่น Dome'], low: ['Hosttail คอนโดแมว รุ่น Tower'], push: ['Hosttail เบาะนอนสัตว์เลี้ยงรุ่น Twinkle'] });
    expect(stockLines(summary)).toEqual(['ไม่เสนอเพราะของหมด: Hosttail ห้องน้ำแมว รุ่น Dome', 'ของเหลือน้อย เช็กก่อนรับออเดอร์: Hosttail คอนโดแมว รุ่น Tower']);
    expect(stockLines({ removed: ['a', 'b', 'c', 'd', 'e'], low: [], push: [] })).toEqual(['ไม่เสนอเพราะของหมด: a · b · c และอีก 2 รายการ']);
    expect(stockLines(null)).toEqual([]);
  });
});
