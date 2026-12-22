import type { Template, TemplateAudience, TemplateUsage, TemplateKind } from '@/lib/api/types';
import { BRAND, type Brand } from '@/lib/constants';
import type { RfmSeg } from '@/lib/domain/rfm';
import { SAMPLE_VALUES, validateTemplate, type TemplateValues } from './outreach';

// หน้า /templates (spec 2026-12-14 ข้อ 4) — ฟังก์ชันล้วน

export const AUDIENCES: ReadonlyArray<TemplateAudience> = ['customer', 'new_lead'];
export const AUDIENCE_LABEL: Readonly<Record<TemplateAudience, string>> = { customer: 'ลูกค้าเก่า', new_lead: 'ลูกค้าใหม่' };
export const NAME_MAX = 100;
export const BODY_MAX = 2000;

/** ไม่มี audience (ข้อมูลก่อน migration) = ใช้ได้ทั้ง 2 กลุ่ม */
export const audienceOf = (t: Pick<Template, 'audience'>): TemplateAudience[] => (t.audience?.length ? [...t.audience] : [...AUDIENCES]);

export type BrandScope = Brand | 'all';
export type AudienceFilter = TemplateAudience | 'all';
export type StatusFilter = 'all' | 'active' | 'inactive';
export const KINDS: ReadonlyArray<TemplateKind> = ['message', 'promo'];
export const KIND_LABEL: Readonly<Record<TemplateKind, string>> = { message: 'Template ข้อความ', promo: 'Template โปรโมชั่น' };
/** template ที่ไม่มี kind (ข้อมูลตัวอย่าง / เว็บก่อนมีแท็บโปร) = ข้อความทั่วไป */
export const kindOf = (t: Pick<Template, 'kind'>): TemplateKind => (t.kind === 'promo' ? 'promo' : 'message');
export const kindCounts = (ts: ReadonlyArray<Template>): Record<TemplateKind, number> => ({
  message: ts.filter((t) => kindOf(t) === 'message').length, promo: ts.filter((t) => kindOf(t) === 'promo').length,
});
export interface TemplateFilter { brand: BrandScope; q: string; audience: AudienceFilter; status: StatusFilter; /** ไม่ระบุ = ทุกชนิด (โหมดที่ไม่แสดงแท็บ) */ kind?: TemplateKind }
export const defaultFilter = (brand: BrandScope): TemplateFilter => ({ brand, q: '', audience: 'all', status: 'all' });

/** กรองตามแบรนด์ / กลุ่ม / สถานะ / คำค้นในชื่อหรือข้อความ แล้วเรียงตามแบรนด์ → ชื่อ */
export function filterTemplates(ts: ReadonlyArray<Template>, f: TemplateFilter): Template[] {
  const q = f.q.trim().toLowerCase();
  return ts
    .filter((t) => (f.brand === 'all' || t.brand === f.brand)
      && (!f.kind || kindOf(t) === f.kind)
      && (f.audience === 'all' || audienceOf(t).includes(f.audience))
      && (f.status === 'all' || (f.status === 'active') === t.active)
      && (!q || t.name.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name, 'th'));
}

export const brandCounts = (ts: ReadonlyArray<Template>): Record<BrandScope, number> => ({
  all: ts.length, bebeplay: ts.filter((t) => t.brand === 'bebeplay').length, hosttail: ts.filter((t) => t.brand === 'hosttail').length,
});

/** ข้อความตอนรายการว่าง: แบรนด์นั้นยังไม่มีเลย / มีแต่ไม่ตรงตัวกรอง */
export function emptyText(ts: ReadonlyArray<Template>, f: TemplateFilter): string {
  const inBrand = ts.filter((t) => (f.brand === 'all' || t.brand === f.brand) && (!f.kind || kindOf(t) === f.kind));
  if (inBrand.length) return 'ไม่มี template ที่ตรงกับตัวกรอง';
  const what = f.kind === 'promo' ? 'template โปรโมชั่น' : 'template';
  return f.brand === 'all' ? `ยังไม่มี ${what}` : `ยังไม่มี ${what} ของ ${BRAND[f.brand]}`;
}

/** แทรก token แทนช่วงที่เลือก [start, end) แล้วคืนตำแหน่ง cursor ใหม่ (ช่วงเกินความยาว = ต่อท้าย) */
export function insertVar(text: string, start: number, end: number, token: string): { text: string; caret: number } {
  const s = Math.min(Math.max(start, 0), text.length);
  const e = Math.min(Math.max(end, s), text.length);
  return { text: text.slice(0, s) + token + text.slice(e), caret: s + token.length };
}

/** ค่าตัวอย่างของ preview: ลูกค้าเก่าไม่มีชื่อโฆษณา, ลูกค้าใหม่ไม่มีสินค้าล่าสุด (เหมือนตอนส่งจริง) */
export const previewValues = (a: TemplateAudience): TemplateValues =>
  a === 'customer' ? { ...SAMPLE_VALUES, ad: '' } : { ...SAMPLE_VALUES, product: '' };

/** กลุ่ม RFM ที่ตั้ง template นี้เป็นค่าเริ่มต้น (ต่อแบรนด์) ตามลำดับกลุ่ม */
export function rfmDefaults(config: ReadonlyArray<RfmSeg>, id: string): { segment: string; brand: Brand }[] {
  const out: { segment: string; brand: Brand }[] = [];
  for (const s of config) {
    if (s.templateBebeplay === id) out.push({ segment: s.key, brand: 'bebeplay' });
    if (s.templateHosttail === id) out.push({ segment: s.key, brand: 'hosttail' });
  }
  return out;
}

export function usageFor(usage: ReadonlyArray<TemplateUsage>, id: string): { batches: number; lastUsedAt: string | null } | null {
  const u = usage.find((x) => x.template_id === id);
  return u ? { batches: Number(u.batches) || 0, lastUsedAt: u.last_used_at } : null;
}

export interface TplForm { id: string | null; brand: Brand; name: string; body: string; active: boolean; audience: TemplateAudience[]; kind: TemplateKind; updatedAt: string | null }
export const emptyForm = (brand: Brand, kind: TemplateKind = 'message'): TplForm => ({ id: null, brand, name: '', body: '', active: true, audience: [...AUDIENCES], kind, updatedAt: null });
export const formOf = (t: Template): TplForm => ({
  id: t.id, brand: t.brand, name: t.name, body: t.body, active: t.active, audience: audienceOf(t), kind: kindOf(t), updatedAt: t.updated_at,
});

/** มีการแก้ที่ยังไม่บันทึก (ไม่นับ updatedAt) */
export const formDirty = (f: TplForm, base: TplForm): boolean =>
  f.id !== base.id || f.brand !== base.brand || f.name !== base.name || f.body !== base.body || f.active !== base.active
  || f.audience.join(',') !== base.audience.join(',') || f.kind !== base.kind;

/** สลับกลุ่ม คงลำดับ customer → new_lead */
export const toggleAudience = (list: ReadonlyArray<TemplateAudience>, a: TemplateAudience): TemplateAudience[] =>
  AUDIENCES.filter((x) => (x === a ? !list.includes(a) : list.includes(x)));

export function validateTemplateForm(f: Pick<TplForm, 'name' | 'body' | 'audience'>): string | null {
  const v = validateTemplate(f.name, f.body);
  if (v) return v;
  if (f.name.trim().length > NAME_MAX) return `ชื่อ template ยาวเกิน ${NAME_MAX} ตัวอักษร`;
  if (f.body.trim().length > BODY_MAX) return `ข้อความยาวเกิน ${BODY_MAX} ตัวอักษร`;
  if (!f.audience.length) return 'เลือกอย่างน้อย 1 กลุ่ม';
  return null;
}
