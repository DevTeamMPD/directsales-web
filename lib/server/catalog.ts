import type { CatalogProduct } from '@/lib/domain/productCatalog';
import data from './productCatalog.json';

/** แคตตาล็อกสินค้า Bebeplay / Hosttail (ฝั่ง server เท่านั้น — ห้าม import จาก component: ไฟล์ ~600 KB)
 *  สร้างใหม่จาก Excel: python3 -I tools/products/build-catalog.py <ไฟล์.xlsx> lib/server/productCatalog.json */
export const CATALOG = data as ReadonlyArray<CatalogProduct>;
