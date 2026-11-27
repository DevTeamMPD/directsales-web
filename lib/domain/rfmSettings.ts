/**
 * หน้าตั้งค่า RFM (/rfm/settings, spec 2026-11-26 ข้อ 5.4) — ฟังก์ชันล้วน
 * กติกาตรวจต้องตรงกับ dsales.dsales_rfm_config_parse (migration 20261127100000)
 */
import type { Brand, DemoCustomer, RfmPreviewRow, Template } from '@/lib/api/types';
import { BRAND } from '@/lib/constants';
import { daysBetween } from './pool';
import { rfmSegment, type RfmSeg } from './rfm';

export const RFM_TONE_MAX = 40;
export const RFM_TEXT_MAX = 500;

/** ช่องตัวเลข: ว่าง = ไม่จำกัด (null) · อื่น ๆ = Number (ทศนิยม/ข้อความ = ไม่ใช่จำนวนเต็ม ให้ rfmConfigErrors จับ) */
export const parseBound = (text: string): number | null => (text.trim() === '' ? null : Number(text.trim()));

/** จำนวนเต็มที่ใส่ใน int4 ของ Postgres ได้ */
const i4 = (n: number): boolean => Number.isInteger(n) && n <= 2147483647;
const int = (n: number | null): n is number => n !== null && i4(n);

/** ตัดเฉพาะ space/tab/CR/LF หัวท้าย เหมือน btrim ของฐานข้อมูล (String.trim ตัดช่องว่าง Unicode อื่นด้วย) */
export const rfmTrim = (s: string): string => s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');

/** ความยาวแบบเดียวกับ char_length ของ Postgres หลังตัดช่องว่างหัวท้าย (นับ code point ไม่ใช่ UTF-16) */
export const rfmTextLength = (s: string): number => Array.from(rfmTrim(s)).length;

function templateError(id: string | null, brand: Brand, brandOf: ReadonlyMap<string, Brand> | null): string {
  if (!id || !brandOf || brandOf.get(id) === brand) return '';
  return `template ของ ${BRAND[brand]} ต้องเป็น template ของแบรนด์ ${BRAND[brand]}`;
}

function segError(s: RfmSeg, brandOf: ReadonlyMap<string, Brand> | null): string {
  if (!s.fallback) {
    if (!int(s.fMin) || s.fMin < 1) return 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1';
    if (s.fMax !== null && (!i4(s.fMax) || s.fMax < s.fMin)) return 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่';
    if (!int(s.rMin) || s.rMin < 0) return 'R ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 0';
    if (s.rMax !== null && (!i4(s.rMax) || s.rMax < s.rMin)) return 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่';
  }
  if (rfmTextLength(s.tone) > RFM_TONE_MAX) return `แนวทางทักยาวเกิน ${RFM_TONE_MAX} ตัวอักษร`;
  if (rfmTextLength(s.behavior) > RFM_TEXT_MAX) return `พฤติกรรมลูกค้ายาวเกิน ${RFM_TEXT_MAX} ตัวอักษร`;
  if (rfmTextLength(s.action) > RFM_TEXT_MAX) return `แคมเปญแนะนำยาวเกิน ${RFM_TEXT_MAX} ตัวอักษร`;
  return templateError(s.templateBebeplay, 'bebeplay', brandOf) || templateError(s.templateHosttail, 'hosttail', brandOf);
}

/** ข้อผิดพลาดข้อแรกของแต่ละกลุ่ม (key → ข้อความ) · templates = null (ยังโหลดไม่ได้) = ไม่ตรวจ template */
export function rfmConfigErrors(
  config: ReadonlyArray<RfmSeg>, templates: ReadonlyArray<Pick<Template, 'id' | 'brand'>> | null,
): Record<string, string> {
  const brandOf = templates ? new Map(templates.map((t) => [t.id, t.brand] as const)) : null;
  const out: Record<string, string> = {};
  for (const s of config) {
    const e = segError(s, brandOf);
    if (e) out[s.key] = e;
  }
  return out;
}

const FIELDS = ['fMin', 'fMax', 'rMin', 'rMax', 'tone', 'behavior', 'action', 'templateBebeplay', 'templateHosttail', 'noOutreach'] as const;

const TEXT_FIELDS: ReadonlySet<string> = new Set(['tone', 'behavior', 'action']);

/** กลุ่มที่แก้ (ช่องที่แก้ได้ต่างจากที่บันทึกไว้ · ข้อความเทียบหลังตัดช่องว่างหัวท้ายแบบฐานข้อมูล) เรียงตามลำดับกติกาของ draft */
export function rfmChangedKeys(draft: ReadonlyArray<RfmSeg>, saved: ReadonlyArray<RfmSeg>): string[] {
  return draft
    .filter((d) => {
      const s = saved.find((x) => x.key === d.key);
      return !s || FIELDS.some((f) => !Object.is(TEXT_FIELDS.has(f) ? rfmTrim(String(d[f])) : d[f], TEXT_FIELDS.has(f) ? rfmTrim(String(s[f])) : s[f]));
    })
    .map((d) => d.key);
}

export interface RfmPreviewLine { key: string; now: number; after: number; delta: number }
/** แถวของ dsales_rfm_config_preview → เรียงตามกติกา กลุ่มที่ไม่มีแถว = 0 */
export function rfmPreviewView(rows: ReadonlyArray<RfmPreviewRow>, config: ReadonlyArray<RfmSeg>): RfmPreviewLine[] {
  return config.map((s) => {
    const r = rows.find((x) => x.segment === s.key);
    const now = Number(r?.n_now ?? 0);
    const after = Number(r?.n_after ?? 0);
    return { key: s.key, now, after, delta: after - now };
  });
}

export interface RfmPoint { orders: number; days: number | null }
/** โหมด fixture: ลูกค้าตัวอย่าง → (จำนวนออเดอร์, วันที่ไม่ได้ซื้อ) แบบเดียวกับ demoBase (purchases[0] = ซื้อล่าสุด) */
export function demoRfmPoints(customers: ReadonlyArray<DemoCustomer>, today: string): RfmPoint[] {
  return customers.map((c) => {
    const last = c.purchases[0]?.date ?? null;
    return { orders: c.purchases.length, days: last ? daysBetween(last, today) : null };
  });
}

/** โหมด fixture: นับต่อกลุ่มตามกติกาที่บันทึก (n_now) / draft (n_after) — ลูกค้าที่ไม่มีกลุ่มไม่นับ เหมือน server */
export function rfmPreviewLocal(points: ReadonlyArray<RfmPoint>, saved: ReadonlyArray<RfmSeg>, draft: ReadonlyArray<RfmSeg>): RfmPreviewRow[] {
  const count = (config: ReadonlyArray<RfmSeg>) => {
    const out: Record<string, number> = {};
    for (const p of points) {
      const k = rfmSegment(p.orders, p.days, config);
      if (k) out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };
  const now = count(saved);
  const after = count(draft);
  return saved.map((s) => ({ segment: s.key, n_now: now[s.key] ?? 0, n_after: after[s.key] ?? 0 }));
}

export const rfmSaveText = (moved: number): string =>
  moved > 0 ? `บันทึกตั้งค่า RFM แล้ว · ลูกค้าย้ายกลุ่ม ${moved.toLocaleString('th-TH')} ราย` : 'บันทึกตั้งค่า RFM แล้ว · ไม่มีลูกค้าย้ายกลุ่ม';
