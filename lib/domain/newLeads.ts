import type { NewLeadCountsJson, NewLeadRowJson, NewLeadWindow } from '@/lib/api/types';
import { PAGE, type Platform } from '@/lib/constants';

// ลูกค้าใหม่ (แท็บใน /mine) — สถานะนาฬิกามาจาก SQL (dsales_new_leads_scoped) ฝั่งเว็บแค่จัดรูปข้อความ
// spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md ข้อ 3

export interface NewLead {
  msId: string; channel: string; platform: Platform; page: string; brand: string | null; name: string;
  ownerTag: string | null; ownerId: string | null; lastAt: string; lastText: string; postId: string | null; adTitle: string | null;
  win: NewLeadWindow; hoursLeft: number | null; silentDays: number;
}
export interface NewLeadCounts { total: number; urgent: number; expired: number }
export type NewLeadWindowFilter = '' | 'urgent' | 'expired';
export type MineTab = 'old' | 'new';

/** iim_sessions.channel → ไอคอนช่องทาง */
const CHANNEL_PLATFORM: Readonly<Record<string, Platform>> = {
  Facebook: 'facebook', Instagram: 'instagram', Line: 'line', TikTok: 'tiktok', WebChat: 'website', Shopee: 'shopee', Lazada: 'lazada',
};

export const WINDOW_CHIPS: ReadonlyArray<{ value: NewLeadWindowFilter; label: string; count: keyof NewLeadCounts }> = [
  { value: '', label: 'ทั้งหมด', count: 'total' },
  { value: 'urgent', label: 'เร่งด่วน', count: 'urgent' },
  { value: 'expired', label: 'หลุดกรอบ', count: 'expired' },
];

const num = (v: number | string | null | undefined): number => (v == null || v === '' ? 0 : Number(v));

export function mapNewLead(r: NewLeadRowJson): NewLead {
  return {
    msId: String(r.ms_id), channel: r.channel, platform: CHANNEL_PLATFORM[r.channel] ?? 'other', page: r.page ?? '', brand: r.brand,
    name: r.name?.trim() || 'ไม่ระบุชื่อ', ownerTag: r.owner_tag, ownerId: r.owner_id, lastAt: r.last_customer_at,
    lastText: r.last_customer_text ?? '', postId: r.post_id, adTitle: r.ad_title, win: r.win,
    hoursLeft: r.hours_left == null ? null : Number(r.hours_left), silentDays: Number(r.silent_days) || 0,
  };
}

export function mapNewLeadCounts(r: NewLeadCountsJson | null | undefined): NewLeadCounts {
  return { total: num(r?.total), urgent: num(r?.urgent), expired: num(r?.expired) };
}

export type WindowTone = 'ok' | 'urgent' | 'expired' | 'muted';
export function windowLabel(l: Pick<NewLead, 'win' | 'hoursLeft' | 'silentDays'>): { text: string; tone: WindowTone } {
  const h = l.hoursLeft ?? 0;
  switch (l.win) {
    case 'open':
      return { text: `เหลือ ${Math.floor(h / 24)} วัน`, tone: 'ok' };
    case 'urgent':
      return { text: h >= 24 ? `เหลือ ${Math.floor(h / 24)} วัน` : `เหลือ ${Math.max(1, Math.floor(h))} ชม.`, tone: 'urgent' };
    case 'expired':
      return { text: 'หลุดกรอบ', tone: 'expired' };
    default:
      return { text: l.silentDays > 0 ? `เงียบ ${l.silentDays} วัน` : 'ทักวันนี้', tone: 'muted' };
  }
}

/** p_owner ของ RPC: หัวหน้าดูในมุมมองเซลล์ (forUser) ก่อน → ตัวเลือกของหัวหน้า ('all' | 'none' | id เซลล์) → 'me' */
export function ownerParam(o: { isAdmin: boolean; forUser: string | null; pick: string }): string {
  if (o.forUser) return o.forUser;
  if (o.isAdmin && o.pick) return o.pick;
  return 'me';
}

export const mineTabFromSearch = (search: string): MineTab => (new URLSearchParams(search).get('tab') === 'new' ? 'new' : 'old');
/** แท็บใหม่ = ?tab=new อย่างเดียว · แท็บเดิม = ไม่มี query (BasePage เขียนตัวกรองของตัวเองลง URL) */
export const mineTabSearch = (tab: MineTab): string => (tab === 'new' ? '?tab=new' : '');

const RANK: Readonly<Record<NewLeadWindow, number>> = { open: 0, urgent: 0, none: 1, expired: 2 };
/** ลำดับเดียวกับ dsales_new_leads_list: เหลือเวลาน้อยก่อน → ช่องทางไม่มีกรอบ (เงียบนานก่อน) → หลุดกรอบ (เพิ่งหลุดก่อน) */
export function compareNewLeads(a: NewLead, b: NewLead): number {
  const ra = RANK[a.win], rb = RANK[b.win];
  if (ra !== rb) return ra - rb;
  if (ra === 0) return (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || a.msId.localeCompare(b.msId);
  if (ra === 1) return a.lastAt.localeCompare(b.lastAt) || a.msId.localeCompare(b.msId);
  return b.lastAt.localeCompare(a.lastAt) || a.msId.localeCompare(b.msId);
}

/** โหมด fixture: กรอง/เรียง/แบ่งหน้าแบบเดียวกับ RPC (ข้อมูลมาจาก lib/fixtures/newLeads.ts ผ่าน state.newLeadsDemo) */
export function demoNewLeads(
  rows: ReadonlyArray<NewLeadRowJson>,
  f: { owner: string; meId: string; brand: string | null; window: string; q: string; page: number },
): { rows: NewLead[]; total: number; counts: NewLeadCounts } {
  const owner = f.owner === 'me' ? f.meId : f.owner;
  const q = f.q.trim().toLowerCase();
  const scoped = rows.map(mapNewLead).filter((l) =>
    (owner === 'all' || (owner === 'none' ? l.ownerId === null : l.ownerId === owner)) && (!f.brand || l.brand === f.brand));
  const counts: NewLeadCounts = {
    total: scoped.length, urgent: scoped.filter((l) => l.win === 'urgent').length, expired: scoped.filter((l) => l.win === 'expired').length,
  };
  const hit = scoped.filter((l) => (!f.window || l.win === f.window) && (!q || l.name.toLowerCase().includes(q))).sort(compareNewLeads);
  return { rows: hit.slice(f.page * PAGE, (f.page + 1) * PAGE), total: hit.length, counts };
}

export function emptyNewLeadsText(o: { busy: boolean; filtered: boolean }): string {
  if (o.busy) return 'กำลังโหลด…';
  return o.filtered ? 'ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง' : 'ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน';
}
