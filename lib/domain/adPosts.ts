import type { AdMatch, AdPostJson, ProductSegmentJson } from '@/lib/api/types';
import { AD_POSTS_PAGE } from '@/lib/constants';
import { localStamp } from '@/lib/format';

// โพสต์โฆษณา + Product Segment (หมวด › รุ่น) — แผน docs/superpowers/plans/2026-12-15-new-leads-plan-2-ad-posts.md
// แคมเปญ/ชุดโฆษณามาจาก public.fb_ads_* ผ่าน dsales_fb_ad_match (คำนวณตอนอ่าน) ฝั่งเว็บแค่จัดข้อความ

export interface ProductSegment { id: string; category: string; model: string | null; sortOrder: number; active: boolean; posts: number }
/** lastSeen / updatedAt = เวลาไทย 'YYYY-MM-DDTHH:MM' · campaign = '' เมื่อจับคู่ไม่ได้ (ดู match) */
export interface AdPost {
  postId: string; adTitle: string; firstSeen: string | null; lastSeen: string | null; rooms: number;
  segmentId: string | null; category: string | null; model: string | null; source: 'ai' | 'manual' | null; aiNote: string | null;
  updatedByName: string | null; updatedAt: string | null;
  match: AdMatch | null; adset: string; campaign: string;
}
/** ตัวกรองหน้า /ad-posts: unset = ยังไม่ระบุ · set = ระบุแล้ว */
export type AdPostStatusFilter = '' | 'unset' | 'set';
export const AD_POST_STATUS: ReadonlyArray<{ value: AdPostStatusFilter; label: string }> = [
  { value: 'unset', label: 'ยังไม่ระบุ' }, { value: 'set', label: 'ระบุแล้ว' }, { value: '', label: 'ทั้งหมด' },
];
/** ข้อความแคมเปญที่จับคู่ไม่ได้เพราะชื่อแอดซ้ำหลายแคมเปญ (ไม่เดา) */
export const AD_AMBIGUOUS = 'ระบุไม่ได้';

/** 'Baby Fence (คอกกั้นเด็ก)' → 'Baby Fence' (ป้ายสั้นในแถว) */
export function shortCategory(c: string | null | undefined): string {
  const t = c?.trim() ?? '';
  return t.replace(/\s*\([^)]*\)\s*$/, '').trim() || t;
}
/** หมวด › รุ่น (ไม่มีรุ่น = หมวดอย่างเดียว) · short = ตัดวงเล็บภาษาไทยของหมวด */
export function segmentLabel(s: { category: string | null | undefined; model: string | null | undefined }, short = false): string {
  const c = short ? shortCategory(s.category) : s.category?.trim() ?? '';
  if (!c) return '';
  const m = s.model?.trim();
  return m ? `${c} › ${m}` : c;
}
/** แคมเปญที่แสดง: จับคู่ได้ = ชื่อแคมเปญ · ชื่อซ้ำหลายแคมเปญ = "ระบุไม่ได้" · ไม่พบ/ไม่มีโฆษณา = '' */
export function adMatchText(match: AdMatch | null | undefined, campaign: string | null | undefined): string {
  if (match === 'ambiguous') return AD_AMBIGUOUS;
  if (match === 'name' || match === 'spend') return campaign?.trim() ?? '';
  return '';
}
/** ลิงก์โพสต์ (post_id = <page>_<post>) */
export const postUrl = (postId: string): string => (postId ? `https://www.facebook.com/${postId}` : '');

export const mapSegment = (r: ProductSegmentJson): ProductSegment => ({
  id: String(r.id), category: r.category, model: r.model?.trim() || null, sortOrder: Number(r.sort_order) || 0, active: r.active !== false,
  posts: Number(r.posts) || 0,
});
/** หมวดของตัวกรอง (รายการที่เปิดใช้ ไม่ซ้ำ เรียงตามรายการ) */
export function categoryOptions(list: ReadonlyArray<ProductSegment>): string[] {
  const out: string[] = [];
  for (const s of list) if (s.active && !out.includes(s.category)) out.push(s.category);
  return out;
}
/** ตัวเลือกของช่องเลือกหมวด › รุ่น: รายการที่เปิดใช้ + รายการเดิมของโพสต์แม้ปิดใช้แล้ว (DB ยอมให้คงค่าเดิม) */
export const segmentOptions = (list: ReadonlyArray<ProductSegment>, currentId: string | null): ProductSegment[] =>
  list.filter((s) => s.active || s.id === currentId);

export function mapAdPost(r: AdPostJson): AdPost {
  return {
    postId: r.post_id, adTitle: r.ad_title?.trim() || '', firstSeen: localStamp(r.first_seen) ?? null, lastSeen: localStamp(r.last_seen) ?? null,
    rooms: Number(r.rooms) || 0, segmentId: r.segment_id == null ? null : String(r.segment_id), category: r.category, model: r.model,
    source: r.source, aiNote: r.ai_note?.trim() || null, updatedByName: r.updated_by_name, updatedAt: localStamp(r.updated_at) ?? null,
    match: r.ad_match, adset: r.adset_name?.trim() ?? '', campaign: r.ad_match === 'name' || r.ad_match === 'spend' ? r.campaign_name?.trim() ?? '' : '',
  };
}

/** โหมด fixture: กรอง/เรียง/แบ่งหน้าเหมือน dsales_ad_posts_list (ยังไม่ระบุก่อน → ห้องมากก่อน → เห็นล่าสุดก่อน) */
export function demoAdPosts(
  rows: ReadonlyArray<AdPostJson>, f: { status: AdPostStatusFilter; category: string; q: string; page: number },
): { rows: AdPost[]; total: number } {
  const cat = f.category.trim().toLowerCase();
  const q = f.q.trim().toLowerCase();
  const hit = rows.map(mapAdPost).filter((p) =>
    (!f.status || (f.status === 'unset' ? p.segmentId === null : p.segmentId !== null))
    && (!cat || (p.category ?? '').toLowerCase() === cat)
    && (!q || p.adTitle.toLowerCase().includes(q) || p.postId.includes(q)),
  ).sort((a, b) => Number(a.segmentId !== null) - Number(b.segmentId !== null) || b.rooms - a.rooms
    || (b.lastSeen ?? '').localeCompare(a.lastSeen ?? '') || a.postId.localeCompare(b.postId));
  return { rows: hit.slice(f.page * AD_POSTS_PAGE, (f.page + 1) * AD_POSTS_PAGE), total: hit.length };
}
