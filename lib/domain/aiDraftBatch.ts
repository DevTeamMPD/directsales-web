import { openSlots, type DraftResponse } from './aiDraft';
import { skipLabel } from './outreach';

/* "AI ร่างข้อความ N คน" จากแถบเลือกของหน้า Direct Sale: ร่างทีละคน → เซลล์ตรวจ → ส่งที่ตรวจแล้วเข้าคิว JST — ฟังก์ชันล้วน */

/** จำนวนคนสูงสุดต่อครั้ง (ต้องไม่เกิน setting ai_draft_send_max ใน DB) */
export const AI_BATCH_MAX = 20;
/** จำนวนที่ร่างพร้อมกัน */
export const AI_BATCH_CONCURRENCY = 3;

export type BatchState = 'waiting' | 'drafting' | 'ready' | 'nosend' | 'error';
export interface BatchItem {
  id: string; name: string; state: BatchState; res: DraftResponse | null;
  /** ข้อความปัจจุบัน (เซลล์แก้ได้) */
  text: string; error: string;
  /** เซลล์กด "ตรวจแล้ว" — เฉพาะรายการที่ตรวจแล้วเท่านั้นที่เข้าคิว · แก้ข้อความหลังตรวจ = ต้องตรวจใหม่ */
  checked: boolean;
  /** ผลหลังกดส่ง: 'queued' หรือเหตุผลที่ข้าม */
  sent: string | null;
}
export const newItem = (l: { id: string; name: string }): BatchItem => ({ id: l.id, name: l.name, state: 'waiting', res: null, text: '', error: '', checked: false, sent: null });

/** เข้าคิวได้: ร่างเสร็จ + ตรวจแล้ว + มีข้อความ + ไม่มีช่อง [ ... ] ค้าง + ยังไม่ได้ส่ง */
export const canQueue = (it: BatchItem): boolean =>
  it.state === 'ready' && it.checked && it.sent !== 'queued' && !!it.text.trim() && openSlots(it.text).length === 0;
/** กด "ตรวจแล้ว" ได้: ร่างเสร็จ มีข้อความ และไม่มีช่องค้าง */
export const canCheck = (it: BatchItem): boolean => it.state === 'ready' && it.sent !== 'queued' && !!it.text.trim() && openSlots(it.text).length === 0;

export interface BatchCounts { total: number; done: number; checked: number; sendable: number; queued: number }
export function batchCounts(items: ReadonlyArray<BatchItem>): BatchCounts {
  return {
    total: items.length,
    done: items.filter((i) => i.state === 'ready' || i.state === 'nosend' || i.state === 'error').length,
    checked: items.filter((i) => i.checked).length,
    sendable: items.filter(canQueue).length,
    queued: items.filter((i) => i.sent === 'queued').length,
  };
}
export const batchHeadText = (c: BatchCounts): string =>
  `ร่างเสร็จ ${c.done} จาก ${c.total} · ตรวจแล้ว ${c.checked}${c.queued ? ` · เข้าคิวแล้ว ${c.queued}` : ''}`;

const SEND_SKIP: Readonly<Record<string, string>> = {
  not_found: 'ไม่พบลีดนี้แล้ว', not_owned: 'ลีดไม่มีเจ้าของแล้ว', invalid_text: 'ข้อความว่างหรือยาวเกิน 2,000 ตัวอักษร',
  open_slot: 'ยังมีช่อง [ ... ] ที่ไม่ได้เติม',
};
export const sendSkipText = (reason: string): string => SEND_SKIP[reason] ?? skipLabel(reason);

/** ป้ายสถานะในรายชื่อด้านซ้าย + class ของ .badge */
export function itemBadge(it: BatchItem): { text: string; cls: string } {
  if (it.sent === 'queued') return { text: 'เข้าคิวแล้ว ✓', cls: 's-won' };
  if (it.sent) return { text: 'ส่งไม่ได้', cls: 's-lost' };
  if (it.state === 'waiting') return { text: 'รอคิวร่าง', cls: 's-new' };
  if (it.state === 'drafting') return { text: 'กำลังร่าง…', cls: 's-new' };
  if (it.state === 'error') return { text: 'ร่างไม่สำเร็จ', cls: 's-lost' };
  if (it.state === 'nosend') return { text: 'AI ไม่แนะนำให้ส่ง', cls: 's-lost' };
  if (it.checked) return { text: 'ตรวจแล้ว', cls: 's-following' };
  if (it.res?.result.need || openSlots(it.text).length) return { text: 'ต้องเช็กก่อนส่ง', cls: 's-callback' };
  return { text: 'รอตรวจ', cls: 's-new' };
}
/** บรรทัดรองใต้ชื่อ: ประเด็นที่ AI เลือก / เหตุผลที่ไม่ส่ง / ข้อผิดพลาด */
export function itemSub(it: BatchItem): string {
  if (it.sent && it.sent !== 'queued') return sendSkipText(it.sent);
  if (it.state === 'error') return it.error || 'ลองกดร่างใหม่';
  if (it.state === 'nosend') return it.res?.result.reason ?? '';
  if (it.state === 'ready') return [it.res?.result.offer, it.res?.result.promo ? `โปร: ${it.res.result.promo}` : ''].filter(Boolean).join(' · ');
  return it.state === 'drafting' ? 'กำลังอ่านแชตและประวัติซื้อ…' : '';
}

export interface DraftSendResult { batches: string[]; queued: number; skipped: Array<{ lead: string; reason: string }> }
/** ใส่ผลการส่งกลับเข้ารายการ: ที่ส่งไปและไม่ถูกข้าม = queued, ที่ถูกข้าม = เหตุผล (ต้องตรวจใหม่ก่อนส่งอีกครั้ง) */
export function applySendResult(items: ReadonlyArray<BatchItem>, sentIds: ReadonlyArray<string>, res: DraftSendResult): BatchItem[] {
  const skipped = new Map(res.skipped.map((s) => [s.lead, s.reason]));
  return items.map((it) => {
    if (!sentIds.includes(it.id)) return it;
    const reason = skipped.get(it.id);
    return reason ? { ...it, sent: reason, checked: false } : { ...it, sent: 'queued' };
  });
}
export const sendToast = (res: DraftSendResult): string =>
  `เข้าคิวส่งข้อความแล้ว ${res.queued} รายการ${res.skipped.length ? ` · ข้าม ${res.skipped.length} รายการ` : ''}`;

/** รายการถัดไปที่ยังต้องตรวจ (วนจากตำแหน่งปัจจุบัน) · ไม่มี = คงที่เดิม */
export function nextToReview(items: ReadonlyArray<BatchItem>, current: number): number {
  for (let k = 1; k <= items.length; k++) {
    const i = (current + k) % items.length;
    const it = items[i];
    if (it.state === 'ready' && !it.checked && it.sent !== 'queued') return i;
  }
  return current;
}
