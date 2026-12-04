import type { NewLeadCountsJson, NewLeadRowJson, NewLeadWindow, Rep } from '@/lib/api/types';
import { PAGE, type Platform } from '@/lib/constants';
import { localStamp } from '@/lib/format';

// ลูกค้าใหม่ (แท็บใน /mine) — สถานะนาฬิกามาจาก SQL (dsales_new_leads_scoped) ฝั่งเว็บแค่จัดรูปข้อความ
// spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md ข้อ 3

/**
 * name = ชื่อที่แสดง ("ไม่ระบุชื่อ" เมื่อห้องไม่มีชื่อ) · chatName = ชื่อแชตจริง ('' = ไม่มี; ใช้คัดลอก/ค้นหา)
 * lastAt = เวลาไทย 'YYYY-MM-DDTHH:MM' (localStamp) · lastMs = epoch ms ของ last_customer_at ใช้เรียงให้ตรงกับ SQL
 */
export interface NewLead {
  msId: string; channel: string; platform: Platform; page: string; brand: string | null; name: string; chatName: string;
  ownerTag: string | null; ownerId: string | null; lastAt: string; lastMs: number; lastText: string; postId: string | null; adTitle: string | null;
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
  const chatName = r.name?.trim() ?? '';
  const ms = Date.parse(r.last_customer_at);
  return {
    msId: String(r.ms_id), channel: r.channel, platform: CHANNEL_PLATFORM[r.channel] ?? 'other', page: r.page ?? '', brand: r.brand,
    name: chatName || 'ไม่ระบุชื่อ', chatName, ownerTag: r.owner_tag, ownerId: r.owner_id,
    lastAt: localStamp(r.last_customer_at) ?? r.last_customer_at, lastMs: Number.isNaN(ms) ? 0 : ms,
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
      // silent_days = floor(ชั่วโมง / 24) จึงไม่ใช่ "วันนี้" ตามปฏิทิน (ทักเมื่อเย็นวานก็เป็น 0)
      return { text: l.silentDays > 0 ? `เงียบ ${l.silentDays} วัน` : 'ทักไม่ถึง 1 วัน', tone: 'muted' };
  }
}

/** p_owner ของ RPC: หัวหน้าดูในมุมมองเซลล์ (forUser) ก่อน → ตัวเลือกของหัวหน้า ('all' | 'none' | id เซลล์) → 'me' */
export function ownerParam(o: { isAdmin: boolean; forUser: string | null; pick: string }): string {
  if (o.forUser) return o.forUser;
  if (o.isAdmin && o.pick) return o.pick;
  return 'me';
}

/** ตัวเลือกเซลล์ในตัวกรองเจ้าของของหัวหน้า: เฉพาะสมาชิก active คนอื่น (เซลล์ที่ปิดใช้งาน RPC ตอบ invalid_user) */
export const ownerPickReps = (reps: ReadonlyArray<Rep>, meId: string): Rep[] => reps.filter((r) => r.active !== false && r.id !== meId);

/** มีตัวกรองที่มีผลจริง: ตัวเลือกเจ้าของ (pick) ใช้เฉพาะหัวหน้าที่ไม่ได้ดูในมุมมองเซลล์ (ดู ownerParam) */
export const newLeadsFiltered = (o: { win: string; q: string; isAdmin: boolean; forUser: string | null; pick: string }): boolean =>
  !!o.win || !!o.q || (o.isAdmin && !o.forUser && !!o.pick);

export const mineTabFromSearch = (search: string): MineTab => (new URLSearchParams(search).get('tab') === 'new' ? 'new' : 'old');
/** query ของแท็บที่เลือก: แก้เฉพาะ tab (ใหม่ = tab=new, เดิม = ลบ tab) query อื่น (ตัวกรองของ BasePage) คงไว้ */
export function mineTabSearch(tab: MineTab, search: string): string {
  const q = new URLSearchParams(search);
  if (tab === 'new') q.set('tab', 'new');
  else q.delete('tab');
  const s = q.toString();
  return s ? `?${s}` : '';
}

const RANK: Readonly<Record<NewLeadWindow, number>> = { open: 0, urgent: 0, none: 1, expired: 2 };
/** ms_id (bigint) เทียบแบบตัวเลขเหมือน SQL: เลขล้วนเทียบความยาวก่อน (ไม่มีศูนย์นำหน้า) */
function compareMsId(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
/** ลำดับเดียวกับ dsales_new_leads_list: เหลือเวลาน้อยก่อน → ช่องทางไม่มีกรอบ (เงียบนานก่อน) → หลุดกรอบ (เพิ่งหลุดก่อน) */
export function compareNewLeads(a: NewLead, b: NewLead): number {
  const ra = RANK[a.win], rb = RANK[b.win];
  if (ra !== rb) return ra - rb;
  if (ra === 0) return (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || compareMsId(a.msId, b.msId);
  if (ra === 1) return a.lastMs - b.lastMs || compareMsId(a.msId, b.msId);
  return b.lastMs - a.lastMs || compareMsId(a.msId, b.msId);
}

/** โหมด fixture: กรอง/เรียง/แบ่งหน้าแบบเดียวกับ RPC (ข้อมูลตัวอย่าง fixtureNewLeads ผ่าน state.newLeadsDemo) */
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
  const hit = scoped.filter((l) => (!f.window || l.win === f.window) && (!q || l.chatName.toLowerCase().includes(q))).sort(compareNewLeads);
  return { rows: hit.slice(f.page * PAGE, (f.page + 1) * PAGE), total: hit.length, counts };
}

/** ข้อความแถวว่าง · โหลดไม่สำเร็จ = '' (แสดงแค่แถบ error ไม่บอกว่า "ไม่มีลูกค้า") */
export function emptyNewLeadsText(o: { busy: boolean; filtered: boolean; failed?: boolean }): string {
  if (o.busy) return 'กำลังโหลด…';
  if (o.failed) return '';
  return o.filtered ? 'ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง' : 'ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน';
}
