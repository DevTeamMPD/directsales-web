import type { PoolRow } from '@/lib/api/types';

/* รายการ "ถึงรอบซื้อซ้ำ" ของหน้าลูกค้าของฉัน / ถังกลาง (dsales_repeat_due) — ฟังก์ชันล้วน */

export interface RepeatInfo { product: string; times: number; cycleDays: number; last: string; dueIn: number }
export interface RepeatInfoJson { product: string | null; times: number | string; cycleDays: number | string; last: string; dueIn: number | string }
export interface RepeatCounts { total: number; over: number; today: number; soon: number }
export type RepeatRow = PoolRow & { repeat: RepeatInfo };

export const mapRepeat = (j: RepeatInfoJson): RepeatInfo => ({
  product: j.product || '—', times: Number(j.times), cycleDays: Number(j.cycleDays), last: j.last, dueIn: Number(j.dueIn),
});
export const mapRepeatCounts = (j: Partial<Record<keyof RepeatCounts, number | string>> | null | undefined): RepeatCounts => ({
  total: Number(j?.total ?? 0), over: Number(j?.over ?? 0), today: Number(j?.today ?? 0), soon: Number(j?.soon ?? 0),
});

/** ป้ายตำแหน่งในรอบ + class ของ .badge (เลยรอบเกินครึ่งรอบ = แดง, เลยรอบ = ส้ม, ถึงรอบวันนี้ = เขียว, ยังไม่ถึง = ฟ้า) */
export function repeatStatus(r: Pick<RepeatInfo, 'dueIn' | 'cycleDays'>): { text: string; cls: string } {
  if (r.dueIn < 0) return { text: `เลยรอบ ${-r.dueIn} วัน`, cls: -r.dueIn * 2 > r.cycleDays ? 's-lost' : 's-callback' };
  if (r.dueIn === 0) return { text: 'ถึงรอบวันนี้', cls: 's-won' };
  return { text: `อีก ${r.dueIn} วันถึงรอบ`, cls: 's-following' };
}
/** จำนวนวันตั้งแต่ซื้อสินค้านี้ล่าสุด = รอบ − วันที่เหลือ */
export const daysSince = (r: Pick<RepeatInfo, 'dueIn' | 'cycleDays'>): number => Math.max(0, r.cycleDays - r.dueIn);
/** ขีด "ถึงรอบ" อยู่ที่ 2/3 ของแถบ · ความยาวแถบ = สัดส่วนวันที่ผ่านไปเทียบกับรอบ (เต็มแถบ = 1.5 รอบ) */
export const BAR_DUE_AT = 66;
export const barPct = (r: Pick<RepeatInfo, 'dueIn' | 'cycleDays'>): number =>
  r.cycleDays > 0 ? Math.round(Math.min(100, Math.max(4, (daysSince(r) / r.cycleDays) * BAR_DUE_AT))) : 0;
export const cycleText = (days: number): string => `ทุก ${days} วัน`;
export const timesText = (n: number): string => `ซื้อมาแล้ว ${n} ครั้ง`;

/** เตรียมร่าง AI: แถวที่มีลีดอยู่แล้ว = ใช้เลย · ยังไม่มีลีด = ต้องจองก่อน (ต้องรู้แบรนด์) · เป็นของคนอื่น = ข้าม */
export interface DraftPlan { ready: Array<{ id: string; name: string }>; claim: Array<{ phone: string; name: string; brand: 'bebeplay' | 'hosttail' }>; skipped: string[] }
export function draftPlan(rows: ReadonlyArray<Pick<PoolRow, 'phone' | 'name' | 'leadId' | 'mine' | 'taken' | 'brands'>>, pageBrand: string): DraftPlan {
  const out: DraftPlan = { ready: [], claim: [], skipped: [] };
  for (const r of rows) {
    if (r.taken && !r.mine) out.skipped.push(`${r.name}: เป็นลูกค้าของเซลล์คนอื่น`);
    else if (r.leadId && r.mine) out.ready.push({ id: r.leadId, name: r.name });
    else {
      const brand = pageBrand === 'bebeplay' || pageBrand === 'hosttail' ? pageBrand : r.brands.find((b): b is 'bebeplay' | 'hosttail' => b === 'bebeplay' || b === 'hosttail');
      if (brand) out.claim.push({ phone: r.phone, name: r.name, brand });
      else out.skipped.push(`${r.name}: ไม่ทราบแบรนด์ — เลือกแบรนด์ที่ช่องด้านบนก่อน`);
    }
  }
  return out;
}

/** รวมแถวที่เพิ่งจองจากหน้านี้กลับเข้ารายการ (แถวจาก server มาก่อนถ้าเบอร์ซ้ำ แต่คงสถานะจองแล้ว) เรียงเลยรอบนานสุดก่อน */
export function mergeKept(fresh: ReadonlyArray<RepeatRow>, kept: ReadonlyArray<RepeatRow>): RepeatRow[] {
  const keptBy = new Map(kept.map((k) => [k.phone, k] as const));
  const seen = new Set(fresh.map((r) => r.phone));
  const out = fresh.map((r) => { const k = keptBy.get(r.phone); return k ? { ...r, leadId: k.leadId, mine: true, taken: k.taken } : r; });
  for (const k of kept) if (!seen.has(k.phone)) out.push(k);
  return out.sort((a, b) => a.repeat.dueIn - b.repeat.dueIn || a.phone.localeCompare(b.phone));
}
