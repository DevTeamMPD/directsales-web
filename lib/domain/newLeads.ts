import type { LeadStatus, NewLeadCountsJson, NewLeadRowJson, NewLeadStage, NewLeadWindow, Rep } from '@/lib/api/types';
import { PAGE, STATUS, type Platform } from '@/lib/constants';
import { localStamp } from '@/lib/format';
import { adMatchText } from './adPosts';

// ลูกค้าใหม่ (แท็บใน /mine) — สถานะนาฬิกามาจาก SQL (dsales_new_leads_scoped) ฝั่งเว็บแค่จัดรูปข้อความ
// spec docs/superpowers/specs/2026-12-04-new-leads-ad-segments-design.md ข้อ 3
// สถานะติดตาม (บันทึก/ส่งข้อความ): spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md ข้อ 3, 5

/**
 * name = ชื่อที่แสดง ("ไม่ระบุชื่อ" เมื่อห้องไม่มีชื่อ) · chatName = ชื่อแชตจริง ('' = ไม่มี; ใช้คัดลอก/ค้นหา)
 * lastAt = เวลาไทย 'YYYY-MM-DDTHH:MM' (localStamp) · lastMs = epoch ms ของ last_customer_at ใช้เรียงให้ตรงกับ SQL
 * stage / stageTag = สถานะดีลจาก tag ห้อง hot_* / warm_* / cold_* (dsales_deal_stage) — ไม่เกี่ยวกับกลุ่ม RFM Hot/Warm/Cold
 * followStatus = สถานะติดตามในเว็บ (ไม่มีบันทึก = new) · lastContactAt = เวลาไทยของการติดต่อล่าสุด · queued = มีข้อความรอส่ง
 */
export interface NewLead {
  msId: string; channel: string; platform: Platform; page: string; brand: string | null; name: string; chatName: string;
  ownerTag: string | null; ownerId: string | null; lastAt: string; lastMs: number; lastText: string; postId: string | null; adTitle: string | null;
  stage: NewLeadStage | null; stageTag: string | null;
  win: NewLeadWindow; hoursLeft: number | null; silentDays: number;
  followStatus: LeadStatus; callbackDate: string | null; interest: string | null; lastContactAt: string | null; lastContactMs: number;
  lastRepName: string | null; queued: boolean;
  /** หมวด › รุ่น ของโพสต์ล่าสุด · campaign = แคมเปญของแอดล่าสุด ('ระบุไม่ได้' เมื่อชื่อแอดซ้ำหลายแคมเปญ, '' = ไม่พบ) · first* = แอดแรกที่พาเข้ามา */
  segmentCategory: string | null; segmentModel: string | null; campaign: string; adset: string;
  firstAdTitle: string | null; firstAdAt: string | null; firstCampaign: string;
}
export interface NewLeadCounts { total: number; urgent: number; expired: number; hot: number; todo: number; today: number }
export type NewLeadWindowFilter = '' | 'urgent' | 'expired';
/** p_stage ของ RPC: '' = ทุกสถานะ · none = ยังไม่มีสถานะดีล */
export type NewLeadStageFilter = '' | NewLeadStage | 'none';
/** p_follow ของ RPC: todo = ยังไม่ติดต่อ · today = นัดวันนี้/เลยนัด · closed = ไม่สนใจ + ติดต่อไม่ได้ */
export type NewLeadFollowFilter = '' | 'todo' | 'today' | 'closed';
export type MineTab = 'old' | 'new';

/** iim_sessions.channel → ไอคอนช่องทาง */
const CHANNEL_PLATFORM: Readonly<Record<string, Platform>> = {
  Facebook: 'facebook', Instagram: 'instagram', Line: 'line', TikTok: 'tiktok', WebChat: 'website', Shopee: 'shopee', Lazada: 'lazada',
};

export const WINDOW_CHIPS: ReadonlyArray<{ value: NewLeadWindowFilter; label: string; count: 'total' | 'urgent' | 'expired' }> = [
  { value: '', label: 'ทั้งหมด', count: 'total' },
  { value: 'urgent', label: 'เร่งด่วน', count: 'urgent' },
  { value: 'expired', label: 'หลุดกรอบ', count: 'expired' },
];
/** ชิปการติดตาม (กดซ้ำ = ยกเลิก) · ไม่สนใจ/ติดต่อไม่ได้ ไม่มีตัวเลข (counts ไม่มีค่านี้) */
export const FOLLOW_CHIPS: ReadonlyArray<{ value: Exclude<NewLeadFollowFilter, ''>; label: string; count: 'todo' | 'today' | null }> = [
  { value: 'todo', label: 'ยังไม่ได้ตาม', count: 'todo' },
  { value: 'today', label: 'นัดวันนี้', count: 'today' },
  { value: 'closed', label: 'ไม่สนใจ/ติดต่อไม่ได้', count: null },
];

/** คำสั้นบนป้ายสถานะดีล (สีของป้ายแยกจากชิป RFM — .stage-pill ใน app.css) */
export const STAGE_WORD: Readonly<Record<NewLeadStage, string>> = { hot: 'Hot', warm: 'Warm', cold: 'Cold' };
/** ตัวเลือกตัวกรองสถานะดีล (แถวตัวกรอง / แผ่นตัวกรอง) — หน้าเว็บแสดงเป็น "สถานะดีล: <label>" ไม่ให้ปนกับกลุ่ม RFM */
export const STAGE_OPTIONS: ReadonlyArray<{ value: NewLeadStageFilter; label: string }> = [
  { value: '', label: 'ทั้งหมด' }, { value: 'hot', label: 'Hot' }, { value: 'warm', label: 'Warm' }, { value: 'cold', label: 'Cold' },
  { value: 'none', label: 'ยังไม่มีสถานะ' },
];
const STAGES: ReadonlySet<string> = new Set(['hot', 'warm', 'cold']);
const asStage = (v: string | null | undefined): NewLeadStage | null => {
  const x = v?.trim().toLowerCase() ?? '';
  return STAGES.has(x) ? (x as NewLeadStage) : null;
};
const FOLLOWS: ReadonlySet<string> = new Set(Object.keys(STATUS));
const asFollow = (v: string | null | undefined): LeadStatus => (v && FOLLOWS.has(v) ? (v as LeadStatus) : 'new');

/** ไม่สนใจ / ติดต่อไม่ได้: ท้ายรายการ ไม่อยู่ในชิปนาฬิกา */
export const isClosedFollow = (s: LeadStatus): boolean => s === 'lost' || s === 'unreachable';
/** นัดวันนี้หรือเลยนัด (is_today ของ SQL) · today = 'YYYY-MM-DD' เวลาไทย */
export const isDueToday = (l: Pick<NewLead, 'followStatus' | 'callbackDate'>, today: string): boolean =>
  l.followStatus === 'callback' && !!l.callbackDate && !!today && l.callbackDate <= today;

/** รายละเอียดของ tag สถานะดีล = ข้อความหลัง "_" ตัวแรก ('hot_cfแล้วรอชำระ' → 'cfแล้วรอชำระ') · ไม่มี = '' */
export function stageDetail(tag: string | null | undefined): string {
  const t = tag?.trim() ?? '';
  const i = t.indexOf('_');
  return i < 0 ? '' : t.slice(i + 1).trim();
}

const num = (v: number | string | null | undefined): number => (v == null || v === '' ? 0 : Number(v));

export function mapNewLead(r: NewLeadRowJson): NewLead {
  const chatName = r.name?.trim() ?? '';
  const ms = Date.parse(r.last_customer_at);
  const cms = r.last_contact_at ? Date.parse(r.last_contact_at) : Number.NaN;
  return {
    msId: String(r.ms_id), channel: r.channel, platform: CHANNEL_PLATFORM[r.channel] ?? 'other', page: r.page ?? '', brand: r.brand,
    name: chatName || 'ไม่ระบุชื่อ', chatName, ownerTag: r.owner_tag, ownerId: r.owner_id,
    lastAt: localStamp(r.last_customer_at) ?? r.last_customer_at, lastMs: Number.isNaN(ms) ? 0 : ms,
    lastText: r.last_customer_text ?? '', postId: r.post_id, adTitle: r.ad_title,
    stage: asStage(r.stage), stageTag: r.stage_tag?.trim() || null, win: r.win,
    hoursLeft: r.hours_left == null ? null : Number(r.hours_left), silentDays: Number(r.silent_days) || 0,
    followStatus: asFollow(r.follow_status), callbackDate: r.callback_date ?? null, interest: r.interest?.trim() || null,
    lastContactAt: localStamp(r.last_contact_at) ?? null, lastContactMs: Number.isNaN(cms) ? 0 : cms,
    lastRepName: r.last_rep_name?.trim() || null, queued: !!r.queued,
    segmentCategory: r.segment_category?.trim() || null, segmentModel: r.segment_model?.trim() || null,
    campaign: adMatchText(r.ad_match, r.campaign_name), adset: r.adset_name?.trim() ?? '',
    firstAdTitle: r.first_ad_title?.trim() || null, firstAdAt: localStamp(r.first_ad_at) ?? null, firstCampaign: r.first_campaign_name?.trim() ?? '',
  };
}

export function mapNewLeadCounts(r: NewLeadCountsJson | null | undefined): NewLeadCounts {
  return {
    total: num(r?.total), urgent: num(r?.urgent), expired: num(r?.expired), hot: num(r?.hot), todo: num(r?.todo), today: num(r?.today),
  };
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
export const newLeadsFiltered = (o: {
  win: string; stage: string; follow?: string; category?: string; q: string; isAdmin: boolean; forUser: string | null; pick: string;
}): boolean => !!o.win || !!o.stage || !!o.follow || !!o.category || !!o.q || (o.isAdmin && !o.forUser && !!o.pick);

/** จำนวนบนปุ่ม "ตัวกรอง" (มือถือ): สถานะดีล + หมวดสินค้า + ตัวเลือกเจ้าของของหัวหน้า (ชิปเวลาตอบ/การติดตามอยู่บนหน้า ไม่นับ) */
export const newLeadsSheetCount = (o: { stage: string; category?: string; isAdmin: boolean; forUser: string | null; pick: string }): number =>
  (o.stage ? 1 : 0) + (o.category ? 1 : 0) + (o.isAdmin && !o.forUser && o.pick ? 1 : 0);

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
/** sort_rank ของ SQL: ไม่สนใจ/ติดต่อไม่ได้ = 3 ก่อนดูนาฬิกา */
const rankOf = (l: NewLead): number => (isClosedFollow(l.followStatus) ? 3 : RANK[l.win]);
/** ms_id (bigint) เทียบแบบตัวเลขเหมือน SQL: เลขล้วนเทียบความยาวก่อน (ไม่มีศูนย์นำหน้า) */
function compareMsId(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}
/**
 * ลำดับเดียวกับ dsales_new_leads_list: เหลือเวลาน้อยก่อน → ช่องทางไม่มีกรอบ (เงียบนานก่อน) → หลุดกรอบ (เพิ่งหลุดก่อน)
 * → ไม่สนใจ/ติดต่อไม่ได้ (ติดต่อล่าสุดก่อน, ไม่เคยติดต่อท้ายสุด)
 */
export function compareNewLeads(a: NewLead, b: NewLead): number {
  const ra = rankOf(a), rb = rankOf(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return (a.hoursLeft ?? 0) - (b.hoursLeft ?? 0) || compareMsId(a.msId, b.msId);
  if (ra === 1) return a.lastMs - b.lastMs || compareMsId(a.msId, b.msId);
  if (ra === 2) return b.lastMs - a.lastMs || compareMsId(a.msId, b.msId);
  return b.lastContactMs - a.lastContactMs || compareMsId(a.msId, b.msId);
}

/**
 * โหมด fixture: กรอง/เรียง/แบ่งหน้าแบบเดียวกับ RPC (ข้อมูลตัวอย่าง fixtureNewLeads ผ่าน state.newLeadsDemo)
 * ปิดการขายแล้ว (won) ไม่อยู่ในรายการและไม่นับ · today = วันนี้ของ state (ใช้กับ "นัดวันนี้")
 */
export function demoNewLeads(
  rows: ReadonlyArray<NewLeadRowJson>,
  f: {
    owner: string; meId: string; brand: string | null; window: string; stage?: string; follow?: string; category?: string; today: string; q: string; page: number;
  },
): { rows: NewLead[]; total: number; counts: NewLeadCounts } {
  const owner = f.owner === 'me' ? f.meId : f.owner;
  const q = f.q.trim().toLowerCase();
  const st = f.stage?.trim().toLowerCase() ?? '';
  const fl = f.follow?.trim().toLowerCase() ?? '';
  const cat = f.category?.trim().toLowerCase() ?? '';
  const scoped = rows.map(mapNewLead).filter((l) => l.followStatus !== 'won'
    && (owner === 'all' || (owner === 'none' ? l.ownerId === null : l.ownerId === owner)) && (!f.brand || l.brand === f.brand));
  const open = scoped.filter((l) => !isClosedFollow(l.followStatus));
  const counts: NewLeadCounts = {
    total: scoped.length, urgent: open.filter((l) => l.win === 'urgent').length, expired: open.filter((l) => l.win === 'expired').length,
    hot: scoped.filter((l) => l.stage === 'hot').length, todo: scoped.filter((l) => l.followStatus === 'new').length,
    today: scoped.filter((l) => isDueToday(l, f.today)).length,
  };
  const hit = scoped.filter((l) =>
    // stage / follow ไม่สนตัวพิมพ์ · none = ยังไม่มีสถานะ (RPC ตอบ invalid_* กับค่าอื่น — ที่นี่ค่าอื่นไม่ตรงแถวไหน)
    (!f.window || (l.win === f.window && !isClosedFollow(l.followStatus)))
    && (!st || (st === 'none' ? l.stage === null : l.stage === st))
    && (!fl || (fl === 'todo' && l.followStatus === 'new') || (fl === 'today' && isDueToday(l, f.today)) || (fl === 'closed' && isClosedFollow(l.followStatus)))
    && (!cat || (cat === 'none' ? l.segmentCategory === null : (l.segmentCategory ?? '').toLowerCase() === cat))
    && (!q || l.chatName.toLowerCase().includes(q)),
  ).sort(compareNewLeads);
  return { rows: hit.slice(f.page * PAGE, (f.page + 1) * PAGE), total: hit.length, counts };
}

/** ข้อความแถวว่าง · โหลดไม่สำเร็จ = '' (แสดงแค่แถบ error ไม่บอกว่า "ไม่มีลูกค้า") */
export function emptyNewLeadsText(o: { busy: boolean; filtered: boolean; failed?: boolean }): string {
  if (o.busy) return 'กำลังโหลด…';
  if (o.failed) return '';
  return o.filtered ? 'ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง' : 'ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน';
}
