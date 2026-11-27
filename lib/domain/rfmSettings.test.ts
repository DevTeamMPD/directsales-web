import { describe, expect, it } from 'vitest';
import type { DemoCustomer } from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG, type RfmSeg } from './rfm';
import {
  RFM_TEXT_MAX, RFM_TONE_MAX, demoRfmPoints, parseBound, rfmChangedKeys, rfmConfigErrors, rfmPreviewLocal, rfmPreviewView, rfmSaveText,
} from './rfmSettings';

const cfg = (): RfmSeg[] => DEFAULT_RFM_CONFIG.map((s) => ({ ...s }));
const set = (c: RfmSeg[], key: string, patch: Partial<RfmSeg>): RfmSeg[] => c.map((s) => (s.key === key ? { ...s, ...patch } : s));
const TPL = [{ id: 'tb', brand: 'bebeplay' as const }, { id: 'th', brand: 'hosttail' as const }];

describe('parseBound', () => {
  it('reads a number field: empty = no limit, anything else = Number', () => {
    expect(parseBound('')).toBeNull();
    expect(parseBound('  ')).toBeNull();
    expect(parseBound('45')).toBe(45);
    expect(parseBound(' 7 ')).toBe(7);
    expect(parseBound('1.5')).toBe(1.5);
    expect(Number.isNaN(parseBound('x'))).toBe(true);
  });
});

describe('rfmConfigErrors (same checks as dsales_rfm_config_parse)', () => {
  it('accepts the default rules', () => {
    expect(rfmConfigErrors(cfg(), TPL)).toEqual({});
  });
  it('checks the ranges of every group except the fallback', () => {
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: 0 }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: null }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: 1.5 }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Promising', { fMax: 1 }), TPL)).toEqual({ Promising: 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMin: -1 }), TPL)).toEqual({ Warm: 'R ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 0' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMax: 10 }), TPL)).toEqual({ Warm: 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Promising', { fMax: Number.NaN }), TPL)).toEqual({ Promising: 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMax: 3e9 }), TPL)).toEqual({ Warm: 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Promising', { fMax: 3e9 }), TPL)).toEqual({ Promising: 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: 3e9 }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMin: 3e9 }), TPL)).toEqual({ Warm: 'R ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 0' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMax: Number.NaN }), TPL)).toEqual({ Warm: 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Lost', { fMin: 0 }), TPL)).toEqual({});
  });
  it('checks text lengths after trimming', () => {
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX) + '  ' }), TPL)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX + 1) }), TPL)).toEqual({ Hot: 'แนวทางทักยาวเกิน 40 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { behavior: 'ก'.repeat(RFM_TEXT_MAX + 1) }), TPL)).toEqual({ Hot: 'พฤติกรรมลูกค้ายาวเกิน 500 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { action: 'ก'.repeat(RFM_TEXT_MAX + 1) }), TPL)).toEqual({ Hot: 'แคมเปญแนะนำยาวเกิน 500 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX) + String.fromCharCode(9, 10) }), TPL)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX) + String.fromCharCode(0xa0) }), TPL)).toEqual({ Hot: 'แนวทางทักยาวเกิน 40 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: '😀'.repeat(RFM_TONE_MAX) }), TPL)).toEqual({}); // นับ code point เหมือน char_length
  });
  it('checks the template brand when the template list is loaded', () => {
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'tb', templateHosttail: 'th' }), TPL)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'th' }), TPL)).toEqual({ Hot: 'template ของ Bebeplay ต้องเป็น template ของแบรนด์ Bebeplay' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateHosttail: 'tb' }), TPL)).toEqual({ Hot: 'template ของ Hosttail ต้องเป็น template ของแบรนด์ Hosttail' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'th' }), null)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'zz' }), TPL)).toEqual({ Hot: 'template ของ Bebeplay ต้องเป็น template ของแบรนด์ Bebeplay' });
  });
});

describe('rfmChangedKeys', () => {
  it('lists the groups whose editable fields differ, in rule order', () => {
    expect(rfmChangedKeys(cfg(), DEFAULT_RFM_CONFIG)).toEqual([]);
    const d = set(set(cfg(), 'Cold', { rMin: 46 }), 'Warm', { rMax: 45, noOutreach: true });
    expect(rfmChangedKeys(d, DEFAULT_RFM_CONFIG)).toEqual(['Warm', 'Cold']);
    expect(rfmChangedKeys(set(cfg(), 'Hot', { tone: 'ต้อนรับ ' + String.fromCharCode(9) }), DEFAULT_RFM_CONFIG)).toEqual([]);
    expect(rfmChangedKeys(set(cfg(), 'Hot', { tone: 'ต้อนรับมาก' }), DEFAULT_RFM_CONFIG)).toEqual(['Hot']);
    expect(rfmChangedKeys(set(cfg(), 'Hot', { fMax: Number.NaN }), DEFAULT_RFM_CONFIG)).toEqual(['Hot']);
  });
});

describe('rfmPreviewView', () => {
  it('orders rows by rule, fills missing groups with 0 and computes the change', () => {
    const v = rfmPreviewView([{ segment: 'Cold', n_now: '476', n_after: 600 }, { segment: 'Warm', n_now: 391, n_after: '267' }], DEFAULT_RFM_CONFIG);
    expect(v.map((r) => r.key)).toEqual(DEFAULT_RFM_CONFIG.map((s) => s.key));
    expect(v.find((r) => r.key === 'Warm')).toEqual({ key: 'Warm', now: 391, after: 267, delta: -124 });
    expect(v.find((r) => r.key === 'Cold')).toEqual({ key: 'Cold', now: 476, after: 600, delta: 124 });
    expect(v.find((r) => r.key === 'Hot')).toEqual({ key: 'Hot', now: 0, after: 0, delta: 0 });
  });
});

describe('fixture preview', () => {
  const c = (id: string, dates: string[]): DemoCustomer => ({ id, name: id, phone: '08' + id, brand: 'bebeplay', purchases: dates.map((date) => ({ date })) } as unknown as DemoCustomer);
  it('turns sample customers into (orders, days) points like demoBase does', () => {
    expect(demoRfmPoints([c('1', ['2026-10-20']), c('2', [])], '2026-11-04')).toEqual([{ orders: 1, days: 15 }, { orders: 0, days: null }]);
  });
  it('counts the points per group under the saved rules and the draft', () => {
    const pts = [{ orders: 1, days: 50 }, { orders: 1, days: 40 }, { orders: 1, days: 70 }, { orders: 0, days: null }];
    const draft = set(set(cfg(), 'Warm', { rMax: 45 }), 'Cold', { rMin: 46 });
    const rows = rfmPreviewLocal(pts, DEFAULT_RFM_CONFIG, draft);
    expect(rows.find((r) => r.segment === 'Warm')).toEqual({ segment: 'Warm', n_now: 2, n_after: 1 });
    expect(rows.find((r) => r.segment === 'Cold')).toEqual({ segment: 'Cold', n_now: 1, n_after: 2 });
    expect(rows.reduce((a, r) => a + Number(r.n_now), 0)).toBe(3);
  });
});

describe('rfmSaveText', () => {
  it('says how many customers changed group', () => {
    expect(rfmSaveText(1234)).toBe('บันทึกตั้งค่า RFM แล้ว · ลูกค้าย้ายกลุ่ม 1,234 ราย');
    expect(rfmSaveText(0)).toBe('บันทึกตั้งค่า RFM แล้ว · ไม่มีลูกค้าย้ายกลุ่ม');
  });
});
