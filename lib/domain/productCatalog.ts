import type { Brand } from '@/lib/constants';

/* แคตตาล็อกสินค้าของแบรนด์ (lib/server/productCatalog.json สร้างจาก Excel ด้วย tools/products/build-catalog.py)
   ฟังก์ชันล้วน: จับคู่ชื่อสินค้าในประวัติซื้อกับแคตตาล็อก + เลือกสินค้าตามวัยของลูก ให้ AI ร่างข้อความใช้ */

export interface CatalogProduct {
  brand: Brand; name: string; desc: string;
  /** ข้อความช่วงวัยเต็ม ๆ จากทีม เช่น "6 เดือน - 3 ปี" / "ได้ทุกวัย" */
  age: string;
  /** เดือน · null ทั้งคู่ = ได้ทุกวัย · ageMax null = ไม่มีเพดาน */
  ageMin: number | null; ageMax: number | null; url: string;
}
/** สินค้าที่ส่งให้ AI (ตัดคำอธิบายให้สั้น) */
export interface ProductNote { name: string; age: string; desc: string; note?: string }
export interface ProductBrief {
  owned: ProductNote[]; forAge: ProductNote[]; related: ProductNote[];
  /** รายละเอียดเต็มของสินค้าที่ลูกค้าพูดถึงในแชต / สินค้าที่ลูกค้ามี — ให้ AI ใช้ตอบคำถามค้าง */
  answers?: ProductNote[];
}

const STOP = new Set(['bebeplay', 'hosttail', 'playtime', 'size', 'premium', 'baby', 'pet', 'pets', 'cat', 'dog', 'new', 'set', 'pcs', 'pac', 'free', 'and', 'the', 'for', 'super', 'safe', 'safety', 'high', 'mini', 'max', 'plus', 'pro', 'smart']);
const norm = (s: string): string => s.toLowerCase().replace(/bebeplay|hosttail|playtime/g, ' ').replace(/[^a-z0-9\u0E00-\u0E7F]+/g, ' ').trim();
/** คำภาษาอังกฤษที่เป็นชื่อรุ่น (≥ 3 ตัว ไม่ใช่คำทั่วไป/ขนาด) */
export const modelTokens = (s: string): string[] =>
  Array.from(new Set((s.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? []).filter((t) => !STOP.has(t) && !/^\d*(cm|mm|in\d|pcs|kg|ml)$/.test(t))));
const trigrams = (s: string): Set<string> => {
  const t = ` ${norm(s).replace(/\s+/g, ' ')} `;
  const out = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
};
/** ความคล้ายของชื่อ 0–1: สัดส่วน trigram ของชื่อในแคตตาล็อกที่พบในชื่อที่ซื้อ (ชื่อที่ซื้อมักยาวกว่า: มีสี/ขนาดต่อท้าย) */
export function nameSimilarity(catalogName: string, boughtName: string): number {
  const a = trigrams(catalogName);
  const b = trigrams(boughtName);
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const g of a) if (b.has(g)) hit++;
  return hit / a.size;
}

/** สินค้าในแคตตาล็อกที่ตรงกับชื่อที่ซื้อที่สุด — ต้องมีชื่อรุ่นตรงกัน + คล้าย ≥ 0.45 หรือคล้าย ≥ 0.75 · ไม่ถึง = null (ไม่เดา) */
export function matchProduct(boughtName: string, catalog: ReadonlyArray<CatalogProduct>): CatalogProduct | null {
  const models = new Set(modelTokens(boughtName));
  let best: CatalogProduct | null = null;
  let bestScore = 0;
  for (const p of catalog) {
    const sim = nameSimilarity(p.name, boughtName);
    const shared = modelTokens(p.name).some((t) => models.has(t));
    if (!(shared ? sim >= 0.45 : sim >= 0.75)) continue;
    const score = sim + (shared ? 0.5 : 0);
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}

/** อายุเป็นเดือนจากวันเกิด ณ วันนี้ (YYYY-MM-DD) · ยังไม่เกิด/ไม่มีวันเกิด = null */
export function ageMonths(birth: string | null, today: string): number | null {
  if (!birth || birth.slice(0, 10) > today.slice(0, 10)) return null;
  const [by, bm, bd] = birth.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.slice(0, 10).split('-').map(Number);
  return Math.max(0, (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0));
}
const hasRange = (p: CatalogProduct): boolean => p.ageMin != null;
export const fitsAge = (p: CatalogProduct, months: number): boolean =>
  !hasRange(p) || (months >= (p.ageMin ?? 0) && (p.ageMax == null || months <= p.ageMax));

/* ── ค้นสินค้าจากข้อความของลูกค้า (ไม่มีชื่อรุ่น เช่น "ที่ชั่งน้ำหนักรับได้กี่กิโล") ── */
const thaiLatin = (s: string): string => s.toLowerCase().replace(/bebeplay|hosttail|playtime/g, '').replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '');
const grams = (s: string): Set<string> => {
  const t = thaiLatin(s);
  const out = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
};
const indexCache = new WeakMap<ReadonlyArray<CatalogProduct>, { tri: Set<string>[]; idf: Map<string, number> }>();
function catalogIndex(cat: ReadonlyArray<CatalogProduct>) {
  let ix = indexCache.get(cat);
  if (!ix) {
    const tri = cat.map((p) => grams(p.name));
    const df = new Map<string, number>();
    for (const t of tri) for (const g of t) df.set(g, (df.get(g) ?? 0) + 1);
    const idf = new Map(Array.from(df, ([g, n]) => [g, Math.log((cat.length + 1) / n)] as const));
    ix = { tri, idf };
    indexCache.set(cat, ix);
  }
  return ix;
}
const SEARCH_MIN_SCORE = 12;
const SEARCH_MIN_HITS = 4;
/**
 * สินค้าในแคตตาล็อกที่ข้อความพูดถึง (เทียบ trigram ของชื่อสินค้า ถ่วงน้ำหนักคำที่พบน้อย) สูงสุด k รายการ
 * ต้องตรง ≥ 4 trigram และคะแนนถึงเกณฑ์ และไม่ต่ำกว่า 60% ของตัวที่ดีที่สุด — ไม่ถึง = [] (ไม่เดา)
 */
export function searchCatalog(texts: ReadonlyArray<string>, cat: ReadonlyArray<CatalogProduct>, k = 3): CatalogProduct[] {
  if (!cat.length) return [];
  const q = new Set<string>();
  for (const t of texts) for (const g of grams(t.slice(0, 400))) q.add(g);
  if (!q.size) return [];
  const { tri, idf } = catalogIndex(cat);
  const scored: Array<{ p: CatalogProduct; score: number }> = [];
  cat.forEach((p, i) => {
    let score = 0;
    let hits = 0;
    for (const g of tri[i]) if (q.has(g)) { score += idf.get(g) ?? 0; hits++; }
    if (hits >= SEARCH_MIN_HITS && score >= SEARCH_MIN_SCORE) scored.push({ p, score });
  });
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  return scored.filter((x) => x.score >= best * 0.6).slice(0, k).map((x) => x.p);
}

const DESC_MAX = 220;
const ANSWER_DESC_MAX = 1500;
const short = (s: string): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > DESC_MAX ? `${t.slice(0, DESC_MAX)}…` : t;
};
const note = (p: CatalogProduct, extra?: string): ProductNote => ({ name: p.name, age: p.age, desc: short(p.desc), ...(extra ? { note: extra } : {}) });

/**
 * ข้อมูลสินค้าที่เกี่ยวกับลูกค้า 1 ราย จากแคตตาล็อกของแบรนด์:
 * - owned   = สินค้าที่ลูกค้ามี (จับคู่จากชื่อในประวัติซื้อ/ประกัน ≤ 4) + หมายเหตุเมื่อลูกโตเกินช่วงวัยของสินค้าแล้ว
 * - forAge  = สินค้าที่ระบุช่วงวัยและตรงกับวัยของลูกตอนนี้ ที่ลูกค้ายังไม่มี (≤ 4, ช่วงวัยแคบก่อน = เจาะจงกว่า)
 * - related = รายละเอียดของสินค้าที่ลูกค้าคล้ายกันซื้อ (≤ 3, ไม่เสนอที่ไม่เหมาะกับวัยลูก)
 */
export function productBrief(
  catalog: ReadonlyArray<CatalogProduct>, brand: Brand,
  input: { bought: ReadonlyArray<string>; alsoBought: ReadonlyArray<string>; childMonths: ReadonlyArray<number>; questions?: ReadonlyArray<string> },
): ProductBrief {
  const cat = catalog.filter((p) => p.brand === brand);
  const kids = input.childMonths.filter((m) => Number.isFinite(m) && m >= 0);
  const ownedSet = new Set<CatalogProduct>();
  for (const n of input.bought) {
    const p = matchProduct(n, cat);
    if (p) ownedSet.add(p);
  }
  const owned = Array.from(ownedSet).slice(0, 4).map((p) => {
    const outgrown = kids.length > 0 && p.ageMax != null && kids.every((m) => m > (p.ageMax as number));
    return note(p, outgrown ? 'ลูกโตเกินช่วงวัยของสินค้านี้แล้ว' : undefined);
  });
  const okForKids = (p: CatalogProduct) => !kids.length || kids.some((m) => fitsAge(p, m));
  const span = (p: CatalogProduct) => (p.ageMax == null ? 9999 : p.ageMax - (p.ageMin ?? 0));
  const forAge = kids.length
    ? cat.filter((p) => hasRange(p) && !ownedSet.has(p) && kids.some((m) => fitsAge(p, m)))
        .sort((a, b) => span(a) - span(b) || (b.ageMin ?? 0) - (a.ageMin ?? 0)).slice(0, 4).map((p) => note(p))
    : [];
  const relatedSet = new Set<CatalogProduct>();
  for (const n of input.alsoBought) {
    const p = matchProduct(n, cat);
    if (p && !ownedSet.has(p) && okForKids(p)) relatedSet.add(p);
  }
  const related = Array.from(relatedSet).slice(0, 3).map((p) => note(p));
  // รายละเอียดเต็มสำหรับตอบคำถาม: สินค้าที่ข้อความของลูกค้าพูดถึงก่อน แล้วตามด้วยสินค้าที่ลูกค้ามี (ล่าสุดก่อน) รวม ≤ 4
  const asked = searchCatalog(input.questions ?? [], cat, 3);
  const answerSet = new Set<CatalogProduct>([...asked, ...Array.from(ownedSet).slice(0, 2)]);
  const answers = Array.from(answerSet).slice(0, 4).map((p) => ({ name: p.name, age: p.age, desc: p.desc.replace(/[ \t]+/g, ' ').trim().slice(0, ANSWER_DESC_MAX) }));
  return { owned, forAge, related, ...(answers.length ? { answers } : {}) };
}
export const briefCount = (b: ProductBrief | null | undefined): number => (b ? new Set([...b.owned, ...b.forAge, ...b.related, ...(b.answers ?? [])].map((n) => n.name)).size : 0);
