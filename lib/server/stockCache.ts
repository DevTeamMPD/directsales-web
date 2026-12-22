import type { Brand } from '@/lib/constants';
import type { CatalogProduct } from '@/lib/domain/productCatalog';
import { buildStockIndex, type StockIndex, type StockRow } from '@/lib/domain/stock';

/** ดัชนีสต็อกรายแบรนด์ (จับคู่ชื่อ ~380 แถวกับแคตตาล็อก) เก็บในหน่วยความจำของ instance 10 นาที — สต็อกซิงก์วันละครั้ง */
const TTL_MS = 10 * 60 * 1000;
const cache = new Map<Brand, { at: number; idx: StockIndex }>();

export async function stockIndexFor(
  brand: Brand, catalog: ReadonlyArray<CatalogProduct>, load: () => Promise<StockRow[] | null>, now: number = Date.now(),
): Promise<StockIndex | null> {
  const hit = cache.get(brand);
  if (hit && now - hit.at < TTL_MS) return hit.idx;
  const rows = await load();
  if (!rows || !rows.length) return hit?.idx ?? null; // อ่านไม่ได้ = ใช้ค่าก่อนหน้า ถ้าไม่มี = ไม่ใช้สต็อก (ร่างต่อได้)
  const idx = buildStockIndex(rows, catalog.filter((p) => p.brand === brand));
  cache.set(brand, { at: now, idx });
  return idx;
}
