import { describe, expect, it } from 'vitest';
import type { Template } from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG } from '@/lib/domain/rfm';
import {
  audienceOf, brandCounts, defaultFilter, emptyForm, emptyText, filterTemplates, formDirty, formOf, insertVar, kindCounts, kindOf, previewValues, rfmDefaults, toggleAudience,
  usageFor, validateTemplateForm,
} from './templates';

const t = (o: Partial<Template>): Template => ({
  id: 'x', brand: 'bebeplay', name: 'n', body: 'b', active: true, audience: ['customer', 'new_lead'], updated_at: null, ...o,
});
const TS: Template[] = [
  t({ id: 'b2', name: 'ข', body: 'โปรเตียง', active: false, audience: ['customer'] }),
  t({ id: 'h1', brand: 'hosttail', name: 'ก', body: 'ทรายแมว', audience: ['customer'] }),
  t({ id: 'b1', name: 'ก', body: 'สวัสดี {ชื่อ}' }),
  t({ id: 'b3', name: 'ค', body: 'โฆษณา', audience: ['new_lead'] }),
];
const ALL = { brand: 'all', q: '', audience: 'all', status: 'all' } as const;

describe('templates page', () => {
  it('audienceOf: missing audience = both', () => {
    expect(audienceOf({ audience: [] })).toEqual(['customer', 'new_lead']);
    expect(audienceOf({ audience: ['new_lead'] })).toEqual(['new_lead']);
  });

  it('filterTemplates: brand, audience, status, search; sorted by brand then name', () => {
    expect(filterTemplates(TS, ALL).map((x) => x.id)).toEqual(['b1', 'b2', 'b3', 'h1']);
    expect(filterTemplates(TS, { ...ALL, brand: 'hosttail' }).map((x) => x.id)).toEqual(['h1']);
    expect(filterTemplates(TS, { ...ALL, audience: 'new_lead' }).map((x) => x.id)).toEqual(['b1', 'b3']);
    expect(filterTemplates(TS, { ...ALL, status: 'inactive' }).map((x) => x.id)).toEqual(['b2']);
    expect(filterTemplates(TS, { ...ALL, status: 'active' }).map((x) => x.id)).toEqual(['b1', 'b3', 'h1']);
    expect(filterTemplates(TS, { ...ALL, q: ' แมว ' }).map((x) => x.id)).toEqual(['h1']);
    expect(filterTemplates(TS, { ...ALL, q: '{ชื่อ}' }).map((x) => x.id)).toEqual(['b1']);
  });

  it('brandCounts / emptyText', () => {
    expect(brandCounts(TS)).toEqual({ all: 4, bebeplay: 3, hosttail: 1 });
    expect(emptyText([], { ...ALL, brand: 'hosttail' })).toBe('ยังไม่มี template ของ Hosttail');
    expect(emptyText([], ALL)).toBe('ยังไม่มี template');
    expect(emptyText(TS, { ...ALL, q: 'ไม่มีคำนี้' })).toBe('ไม่มี template ที่ตรงกับตัวกรอง');
  });

  it('insertVar: at the caret, replacing a selection', () => {
    expect(insertVar('สวัสดี  ครับ', 7, 7, '{ชื่อ}')).toEqual({ text: 'สวัสดี {ชื่อ} ครับ', caret: 13 });
    expect(insertVar('ab', 0, 2, '{ร้าน}')).toEqual({ text: '{ร้าน}', caret: 6 });
    expect(insertVar('ab', 9, 9, 'X')).toEqual({ text: 'abX', caret: 3 });
  });

  it('previewValues: old customers have no ad, new leads have no last product', () => {
    expect(previewValues('customer')).toMatchObject({ name: 'คุณสมใจ', product: 'เตียงนอนเด็กรุ่นคลาสสิก', ad: '' });
    expect(previewValues('new_lead')).toMatchObject({ name: 'คุณสมใจ', product: '', ad: 'VDO น้องอคิณ' });
  });

  it('rfmDefaults: segments using the template as their default, per brand', () => {
    const cfg = DEFAULT_RFM_CONFIG.map((s) =>
      s.key === 'Champion' ? { ...s, templateBebeplay: 'b1' } : s.key === 'Lost' ? { ...s, templateHosttail: 'b1', templateBebeplay: 'b1' } : s);
    expect(rfmDefaults(cfg, 'b1')).toEqual([
      { segment: 'Champion', brand: 'bebeplay' }, { segment: 'Lost', brand: 'bebeplay' }, { segment: 'Lost', brand: 'hosttail' },
    ]);
    expect(rfmDefaults(cfg, 'zz')).toEqual([]);
  });

  it('usageFor: number from string, null when never used', () => {
    expect(usageFor([{ template_id: 'b1', batches: '18', last_used_at: '2026-11-04T02:15:00Z' }], 'b1')).toEqual({ batches: 18, lastUsedAt: '2026-11-04T02:15:00Z' });
    expect(usageFor([], 'b1')).toBeNull();
  });

  it('form: empty / from template / dirty / audience toggle / validation', () => {
    const e = emptyForm('hosttail');
    expect(e).toEqual({ id: null, brand: 'hosttail', name: '', body: '', active: true, audience: ['customer', 'new_lead'], kind: 'message', updatedAt: null });
    const f = formOf(TS[0]);
    expect(f).toMatchObject({ id: 'b2', brand: 'bebeplay', active: false, audience: ['customer'] });
    expect(formDirty(f, f)).toBe(false);
    expect(formDirty({ ...f, name: 'x' }, f)).toBe(true);
    expect(formDirty({ ...f, audience: ['customer', 'new_lead'] }, f)).toBe(true);
    expect(toggleAudience(['customer'], 'new_lead')).toEqual(['customer', 'new_lead']);
    expect(toggleAudience(['new_lead'], 'customer')).toEqual(['customer', 'new_lead']);
    expect(toggleAudience(['customer', 'new_lead'], 'customer')).toEqual(['new_lead']);
    expect(validateTemplateForm({ ...e, body: 'x' })).toBe('ใส่ชื่อ template');
    expect(validateTemplateForm({ ...e, name: 'x' })).toBe('ใส่ข้อความของ template');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y', audience: [] })).toBe('เลือกอย่างน้อย 1 กลุ่ม');
    expect(validateTemplateForm({ ...e, name: 'x'.repeat(101), body: 'y' })).toBe('ชื่อ template ยาวเกิน 100 ตัวอักษร');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y'.repeat(2001) })).toBe('ข้อความยาวเกิน 2000 ตัวอักษร');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y' })).toBeNull();
  });
});

describe('template kinds (Template โปรโมชั่น tab)', () => {
  const T = (over: Partial<Template>): Template => ({ id: 'x', brand: 'bebeplay', name: 'n', body: 'b', active: true, audience: ['customer'], updated_at: null, ...over });
  it('kindOf defaults to message, kindCounts and the kind filter split the two tabs', () => {
    const ts = [T({ id: 'a' }), T({ id: 'b', kind: 'promo', name: 'ส่วนลด15%' }), T({ id: 'c', kind: 'message' })];
    expect(ts.map(kindOf)).toEqual(['message', 'promo', 'message']);
    expect(kindCounts(ts)).toEqual({ message: 2, promo: 1 });
    expect(filterTemplates(ts, { ...defaultFilter('all'), kind: 'promo' }).map((t) => t.id)).toEqual(['b']);
    expect(filterTemplates(ts, { ...defaultFilter('all'), kind: 'message' }).map((t) => t.id).sort()).toEqual(['a', 'c']);
    expect(filterTemplates(ts, defaultFilter('all'))).toHaveLength(3);
    expect(emptyText([T({ id: 'a' })], { ...defaultFilter('all'), kind: 'promo' })).toBe('ยังไม่มี template โปรโมชั่น');
    expect(emptyText([T({ id: 'a' })], { ...defaultFilter('hosttail'), kind: 'promo' })).toBe('ยังไม่มี template โปรโมชั่น ของ Hosttail');
  });
  it('forms carry the kind: new forms take the tab kind, formOf reads it, and changing it is dirty', () => {
    expect(emptyForm('bebeplay').kind).toBe('message');
    expect(emptyForm('bebeplay', 'promo').kind).toBe('promo');
    expect(formOf(T({ kind: 'promo' })).kind).toBe('promo');
    expect(formOf(T({})).kind).toBe('message');
    const base = emptyForm('bebeplay');
    expect(formDirty({ ...base, kind: 'promo' }, base)).toBe(true);
  });
});
