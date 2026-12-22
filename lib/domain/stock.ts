import { matchProduct, type CatalogProduct, type ProductBrief, type ProductNote } from './productCatalog';

/* สต็อกสินค้าสำหรับ AI ร่างข้อความ (dsales_ai_stock): ไม่เสนอของที่หมด / ดันของที่ค้างสต็อก — ฟังก์ชันล้วน */

/** แถวของ dsales_ai_stock: 1 แถว = 1 SKU (แยกสี/ขนาด) */
export interface StockRow { sku: string; name: string; qty: number; s30: number; status: string | null }
export type StockState = 'out' | 'low' | 'ok' | 'over';
export interface StockInfo { state: StockState; qty: number; variants: number }
export interface StockIndex { byCatalog: Map<string, StockInfo>; byName: Map<string, StockInfo> }

const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** สถานะของสินค้า 1 ชิ้นจากทุก SKU (สี/ขนาด): ไม่มีตัวไหนขายได้ = หมด · ตัวที่ขายได้มีแต่ Critical/Low = เหลือน้อย · มี Overstock = ค้างเยอะ */
export function stockInfo(rows: ReadonlyArray<StockRow>): StockInfo {
  const live = rows.filter((r) => r.qty > 0);
  const qty = live.reduce((a, r) => a + r.qty, 0);
  if (!live.length) return { state: 'out', qty: 0, variants: rows.length };
  if (live.every((r) => r.status === 'Critical' || r.status === 'Low')) return { state: 'low', qty, variants: rows.length };
  return { state: live.some((r) => r.status === 'Overstock') ? 'over' : 'ok', qty, variants: rows.length };
}

/** รวมแถวสต็อกเป็นรายสินค้า: ตามสินค้าในแคตตาล็อกที่ชื่อจับคู่ได้ (รวมทุกสี/ขนาด) และตามชื่อในสต็อกตรงตัว */
export function buildStockIndex(rows: ReadonlyArray<StockRow>, catalog: ReadonlyArray<CatalogProduct>): StockIndex {
  const cat = new Map<string, StockRow[]>();
  const name = new Map<string, StockRow[]>();
  const push = (m: Map<string, StockRow[]>, k: string, r: StockRow) => { const a = m.get(k); if (a) a.push(r); else m.set(k, [r]); };
  for (const r of rows) {
    push(name, key(r.name), r);
    const p = matchProduct(r.name, catalog);
    if (p) push(cat, p.name, r);
  }
  const info = (m: Map<string, StockRow[]>) => new Map(Array.from(m, ([k, v]) => [k, stockInfo(v)] as const));
  return { byCatalog: info(cat), byName: info(name) };
}

/** สต็อกของชื่อสินค้า (จากประวัติซื้อ / แคตตาล็อก): จับคู่แคตตาล็อกก่อน ไม่ได้ = ชื่อตรงตัว · ไม่พบ = null (ไม่รู้ — ไม่ตัดออก) */
export function stockOf(productName: string, idx: StockIndex, catalog: ReadonlyArray<CatalogProduct>): StockInfo | null {
  const direct = idx.byCatalog.get(productName);
  if (direct) return direct;
  const p = matchProduct(productName, catalog);
  return (p && idx.byCatalog.get(p.name)) || idx.byName.get(key(productName)) || null;
}

const NOTE: Readonly<Record<StockState, string>> = { out: 'ของหมดสต็อก — ห้ามเสนอ', low: '', ok: '', over: 'มีของพร้อมส่งจำนวนมาก' };
/** หมายเหตุสต็อกที่ใส่ให้ AI (เหลือน้อย/ปกติ = ไม่ใส่ — AI ห้ามพูดเรื่องจำนวนสต็อกกับลูกค้า) */
export const stockNote = (s: StockInfo | null): string => (s ? NOTE[s.state] : '');

export interface StockSummary { removed: string[]; low: string[]; push: string[] }
const uniq = (a: string[]): string[] => Array.from(new Set(a));

/**
 * ใส่สต็อกลงในข้อมูลสินค้าของลูกค้า:
 * - forAge / related: ตัดของที่หมด, เรียงของค้างสต็อกขึ้นก่อน (ลำดับเดิมคงไว้ในกลุ่มเดียวกัน), ใส่หมายเหตุ
 * - owned: คงไว้ (AI ยังต้องรู้ว่าลูกค้ามีอะไร) แต่ใส่หมายเหตุเมื่อของหมด
 * คืนสรุปให้ป๊อปอัป: ตัดออกเพราะหมด / เหลือน้อย / ควรดัน
 */
export function applyStockToBrief(b: ProductBrief, idx: StockIndex, catalog: ReadonlyArray<CatalogProduct>): { brief: ProductBrief; summary: StockSummary } {
  const removed: string[] = [];
  const low: string[] = [];
  const push: string[] = [];
  const withNote = (n: ProductNote, extra: string): ProductNote => (extra ? { ...n, note: [n.note, extra].filter(Boolean).join(' · ') } : n);
  const offerable = (list: ProductNote[]): ProductNote[] => {
    const kept: Array<{ n: ProductNote; over: boolean }> = [];
    for (const n of list) {
      const s = stockOf(n.name, idx, catalog);
      if (s?.state === 'out') { removed.push(n.name); continue; }
      if (s?.state === 'low') low.push(n.name);
      if (s?.state === 'over') push.push(n.name);
      kept.push({ n: withNote(n, stockNote(s)), over: s?.state === 'over' });
    }
    return [...kept.filter((k) => k.over), ...kept.filter((k) => !k.over)].map((k) => k.n);
  };
  const owned = b.owned.map((n) => withNote(n, stockOf(n.name, idx, catalog)?.state === 'out' ? 'ของหมดสต็อก — ห้ามชวนซื้อซ้ำตัวนี้' : ''));
  const brief = { owned, forAge: offerable(b.forAge), related: offerable(b.related) };
  return { brief, summary: { removed: uniq(removed), low: uniq(low), push: uniq(push) } };
}

/** บรรทัดในป๊อปอัปให้เซลล์เห็น (AI ไม่เขียนเรื่องสต็อกในข้อความถึงลูกค้า) · ไม่มีอะไร = [] */
export function stockLines(s: StockSummary | null | undefined): string[] {
  if (!s) return [];
  const cut = (a: string[]) => a.slice(0, 3).join(' · ') + (a.length > 3 ? ` และอีก ${a.length - 3} รายการ` : '');
  return [
    s.removed.length ? `ไม่เสนอเพราะของหมด: ${cut(s.removed)}` : '',
    s.low.length ? `ของเหลือน้อย เช็กก่อนรับออเดอร์: ${cut(s.low)}` : '',
  ].filter(Boolean);
}
