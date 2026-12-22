import { describe, expect, it } from 'vitest';
import type { DraftResponse } from './aiDraft';
import {
  applySendResult, batchCounts, batchHeadText, canCheck, canQueue, itemBadge, itemSub, newItem, nextToReview, sendSkipText, sendToast, type BatchItem,
} from './aiDraftBatch';

const res = (over: Partial<DraftResponse['result']> = {}): DraftResponse => ({
  result: { should_send: true, summary: [], offer: 'ทรายแมว — ถึงรอบซื้อซ้ำ', promo: 'Hosttail ส่วนลด15%', need: '', draft: 'สวัสดีค่ะ', reason: 'r', ...over },
  tone: 'friendly', threadDays: null, replyHour: null, stock: [],
  used: { chat: 1, buys: 1, logs: 0, cdp: false, rfm: null, noOutreach: false, style: 0, insights: false, catalog: 0, promos: 1 },
});
const it0 = (over: Partial<BatchItem> = {}): BatchItem => ({ ...newItem({ id: 'L1', name: 'ขวัญใจ' }), state: 'ready', res: res(), text: 'สวัสดีค่ะ', ...over });

describe('AI draft batch (multi-select)', () => {
  it('only reviewed, complete drafts can be queued', () => {
    expect(canQueue(it0())).toBe(false); // ยังไม่ตรวจ
    expect(canQueue(it0({ checked: true }))).toBe(true);
    expect(canQueue(it0({ checked: true, text: 'ลด [โปรปัจจุบัน]' }))).toBe(false);
    expect(canQueue(it0({ checked: true, text: '   ' }))).toBe(false);
    expect(canQueue(it0({ checked: true, state: 'nosend' }))).toBe(false);
    expect(canQueue(it0({ checked: true, sent: 'queued' }))).toBe(false);
    expect(canCheck(it0())).toBe(true);
    expect(canCheck(it0({ text: 'ลด [โปรปัจจุบัน]' }))).toBe(false);
    expect(canCheck(it0({ state: 'drafting' }))).toBe(false);
  });
  it('counts and header text', () => {
    const items = [it0({ checked: true }), it0({ id: 'L2', state: 'drafting' }), it0({ id: 'L3', state: 'nosend' }), it0({ id: 'L4', checked: true, sent: 'queued' })];
    const c = batchCounts(items);
    expect(c).toEqual({ total: 4, done: 3, checked: 2, sendable: 1, queued: 1 });
    expect(batchHeadText(c)).toBe('ร่างเสร็จ 3 จาก 4 · ตรวจแล้ว 2 · เข้าคิวแล้ว 1');
    expect(batchHeadText(batchCounts([it0()]))).toBe('ร่างเสร็จ 1 จาก 1 · ตรวจแล้ว 0');
  });
  it('badges and sub lines follow the item state', () => {
    expect(itemBadge(newItem({ id: 'a', name: 'a' })).text).toBe('รอคิวร่าง');
    expect(itemBadge(it0({ state: 'drafting' })).text).toBe('กำลังร่าง…');
    expect(itemBadge(it0()).text).toBe('รอตรวจ');
    expect(itemBadge(it0({ res: res({ need: 'เช็กสี' }) })).text).toBe('ต้องเช็กก่อนส่ง');
    expect(itemBadge(it0({ text: 'ลด [โปรปัจจุบัน]' })).text).toBe('ต้องเช็กก่อนส่ง');
    expect(itemBadge(it0({ checked: true })).text).toBe('ตรวจแล้ว');
    expect(itemBadge(it0({ state: 'nosend' })).text).toBe('AI ไม่แนะนำให้ส่ง');
    expect(itemBadge(it0({ state: 'error' })).text).toBe('ร่างไม่สำเร็จ');
    expect(itemBadge(it0({ sent: 'queued' }))).toEqual({ text: 'เข้าคิวแล้ว ✓', cls: 's-won' });
    expect(itemBadge(it0({ sent: 'already_queued' })).text).toBe('ส่งไม่ได้');
    expect(itemSub(it0())).toBe('ทรายแมว — ถึงรอบซื้อซ้ำ · โปร: Hosttail ส่วนลด15%');
    expect(itemSub(it0({ state: 'nosend', res: res({ reason: 'แชตล่าสุดเป็นเรื่องเคลม' }) }))).toBe('แชตล่าสุดเป็นเรื่องเคลม');
    expect(itemSub(it0({ sent: 'already_queued' }))).toBe('อยู่ในคิวส่งข้อความแล้ว');
    expect(itemSub(it0({ state: 'error', error: 'AI ตอบไม่สำเร็จ' }))).toBe('AI ตอบไม่สำเร็จ');
    expect(sendSkipText('open_slot')).toBe('ยังมีช่อง [ ... ] ที่ไม่ได้เติม');
    expect(sendSkipText('window_closed')).toContain('7 วัน');
  });
  it('applySendResult marks queued and skipped items; skipped ones need a new review', () => {
    const items = [it0({ checked: true }), it0({ id: 'L2', checked: true }), it0({ id: 'L3' })];
    const out = applySendResult(items, ['L1', 'L2'], { batches: ['b'], queued: 1, skipped: [{ lead: 'L2', reason: 'no_chat_room' }] });
    expect(out.map((i) => [i.sent, i.checked])).toEqual([['queued', true], ['no_chat_room', false], [null, false]]);
    expect(sendToast({ batches: ['b'], queued: 1, skipped: [{ lead: 'L2', reason: 'x' }] })).toBe('เข้าคิวส่งข้อความแล้ว 1 รายการ · ข้าม 1 รายการ');
    expect(sendToast({ batches: [], queued: 3, skipped: [] })).toBe('เข้าคิวส่งข้อความแล้ว 3 รายการ');
  });
  it('nextToReview walks to the next unreviewed draft and wraps', () => {
    const items = [it0({ checked: true }), it0({ id: 'L2', state: 'nosend' }), it0({ id: 'L3' }), it0({ id: 'L4', sent: 'queued' })];
    expect(nextToReview(items, 0)).toBe(2);
    expect(nextToReview(items, 2)).toBe(2);
    expect(nextToReview([it0({ checked: true })], 0)).toBe(0);
    expect(nextToReview([it0({ id: 'a' }), it0({ id: 'b', checked: true })], 1)).toBe(0);
  });
});
