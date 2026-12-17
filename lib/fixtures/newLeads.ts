import type { LeadStatus, NewLeadDemoLogJson, NewLeadRowJson, NewLeadStage, NewLeadWindow, Rep } from '@/lib/api/types';

// โหมด fixture ของแท็บ "ลูกค้าใหม่": ห้องตัวอย่างคงที่ เวลาอ้างอิง "ตอนเที่ยงของวันนี้" ของ fixture (today = 2026-11-04)
// ครบทุกสถานะ: open / urgent (วันและชั่วโมง) / expired / none (LINE) และเจ้าของ: ตัวเอง, เซลล์อื่น, ไม่มี tag
// สถานะดีล (tag hot_/warm_/cold_ ใน JST): Dev MPD มี hot (ห้องเร่งด่วน) / warm / cold และห้องที่ยังไม่มีสถานะ · ห้องไม่มี tag มี hot 1 ห้อง
// สถานะติดตาม (บันทึกในเว็บ): Dev MPD มีนัดวันนี้ 1 · กำลังติดตาม 1 (มีแถวที่ worker ส่ง) · รอส่ง 1 · ยังไม่ติดต่อ 3 · เซลล์อื่นมีห้องไม่สนใจ 1

/** daysAgo + time = เวลาไทยของบันทึก · dueIn = วันนัด (วันจากวันนี้) · worker = แถวที่ worker ส่ง · ผู้บันทึก = เจ้าของห้อง */
interface SeedLog {
  daysAgo: number; time: string; type: 'call' | 'chat'; result: string; note?: string; status: LeadStatus; dueIn?: number; worker?: boolean;
}
/** บันทึกเรียงเก่า → ใหม่ (ติดต่อล่าสุด = แถวสุดท้าย) · callbackIn = วันนัด (วันจากวันนี้) */
interface SeedFollow { status: LeadStatus; callbackIn?: number; interest?: string; queued?: boolean; logs?: SeedLog[] }
interface Seed {
  name: string; channel: string; page: string; brand: string | null; owner: 'me' | 'other' | null; hoursAgo: number; text: string; ad: string | null;
  stage?: string; follow?: SeedFollow;
  /** หมวด › รุ่น ของโพสต์ [หมวด, รุ่น] · campaign = แคมเปญที่จับคู่ได้ ('?' = ชื่อแอดซ้ำหลายแคมเปญ) · firstAd = แอดแรก (ต่างจากแอดล่าสุด) */
  seg?: [string, string | null]; campaign?: string; firstAd?: [string, string];
}
const FENCE = 'Baby Fence (คอกกั้นเด็ก)';
const SEEDS: ReadonlyArray<Seed> = [
  {
    name: 'คุณแพรวา', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 20, text: 'สนใจคอก Homie ไซซ์ 180 ค่ะ', ad: 'VDO3',
    stage: 'warm_ลูกค้ารอตัดสินใจ', seg: [FENCE, 'Homie'], campaign: 'Messages-fbads&bebeplay-Fence-7in1 Homie',
    follow: {
      status: 'callback', callbackIn: 0, interest: 'คอก Homie 180',
      logs: [{ daysAgo: 1, time: '15:20', type: 'call', result: 'คุยแล้ว', note: 'ขอปรึกษาแฟนก่อน นัดโทรกลับวันนี้', status: 'callback', dueIn: 0 }],
    },
  },
  {
    name: 'Mild Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 150, text: 'ผ่อนบัตรได้ไหมคะ', ad: 'VDO น้องอคิณ แม่มุ่ย',
    stage: 'hot_cfแล้วรอชำระ', seg: [FENCE, 'HugBear'], campaign: 'Message-fbads&bebeplay-fence-hugbear',
    firstAd: ['VDO3', 'Messages-fbads&bebeplay-Fence-7in1 Homie'],
    follow: {
      status: 'following', interest: 'คอก Hug Bear Set',
      logs: [
        { daysAgo: 3, time: '10:05', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ส่งตารางผ่อน 0% 10 เดือนให้แล้ว', status: 'following' },
        { daysAgo: 2, time: '14:30', type: 'chat', result: 'ส่งข้อความแล้ว', note: 'สวัสดีค่ะ คุณ Mild Ch. 😊 โปรผ่อน 0% ยังอยู่ถึงสิ้นเดือนนะคะ', status: 'following', worker: true },
      ],
    },
  },
  {
    name: 'Nok Natcha', channel: 'Instagram', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 130, text: 'ขอราคาเก้าอี้หัดนั่ง', ad: null,
    follow: { status: 'new', queued: true },
  },
  { name: 'แม่น้องข้าวปั้น', channel: 'Line', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 240, text: 'เดี๋ยวขอปรึกษาสามีก่อนนะคะ', ad: null },
  { name: 'Ploy P.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 200, text: 'ขอดูรูปสีเทาค่ะ', ad: 'VDO-ปอม', stage: 'cold_ลูกค้าสนใจสินค้า', campaign: '?' },
  {
    name: 'Ton Thanakorn', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: 'other', hoursAgo: 40, text: 'คอกแมวมีไซซ์ใหญ่ไหม', ad: 'แมวคุณปัง',
    seg: ['Pet Fence (คอกสัตว์เลี้ยง)', null], campaign: 'Messages-fbads&hosttail-fence-pet home',
    follow: { status: 'following', logs: [{ daysAgo: 1, time: '11:00', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ส่งรูปคอกแมวไซซ์ XL ให้แล้ว', status: 'following' }] },
  },
  { name: 'Jenny Kh.', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: null, hoursAgo: 160, text: 'ส่งต่างจังหวัดไหมคะ', ad: 'VDO-บิชอง' },
  { name: 'Bew Siri', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: null, hoursAgo: 10, text: 'มีหน้าร้านไหมคะ', ad: 'C30101_คอก Hug Bear Set', stage: 'hot_รอสินค้าเข้า',
    seg: [FENCE, 'HugBear'], campaign: 'Message-fbads&bebeplay-fence-hugbear' },
  {
    name: 'Fon Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'other', hoursAgo: 60, text: 'ราคานี้รวมส่งไหมคะ', ad: 'VDO3',
    seg: [FENCE, 'Homie'], campaign: 'Messages-fbads&bebeplay-Fence-7in1 Homie',
    follow: { status: 'lost', logs: [{ daysAgo: 1, time: '16:45', type: 'chat', result: 'ตอบกลับแล้ว', note: 'ซื้อร้านอื่นไปแล้ว', status: 'lost' }] },
  },
];

const WINDOW_H = 7 * 24, URGENT_H = 2 * 24;
const FB = new Set(['Facebook', 'Instagram']);

/** วันที่ (YYYY-MM-DD) ห่างจาก today n วัน */
function dayOf(today: string, n: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const logAt = (today: string, l: SeedLog): string => new Date(`${dayOf(today, -l.daysAgo)}T${l.time}:00+07:00`).toISOString();
const ownerOf = (s: Seed, meId: string, other: string | null): string | null => (s.owner === 'me' ? meId : s.owner === 'other' ? other : null);
const otherOf = (reps: ReadonlyArray<Rep>, meId: string): string | null => reps.find((r) => r.id !== meId)?.id ?? null;
const nameOf = (reps: ReadonlyArray<Rep>, id: string | null): string | null => (id ? reps.find((r) => r.id === id)?.name ?? null : null);

export function fixtureNewLeads(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadRowJson[] {
  const noon = new Date(`${today}T12:00:00+07:00`).getTime();
  const other = otherOf(reps, meId);
  return SEEDS.map((s, i) => {
    const at = new Date(noon - s.hoursAgo * 3600_000).toISOString();
    const left = FB.has(s.channel) ? WINDOW_H - s.hoursAgo : null;
    const win: NewLeadWindow = left === null ? 'none' : left <= 0 ? 'expired' : left <= URGENT_H ? 'urgent' : 'open';
    const ownerId = ownerOf(s, meId, other);
    const f = s.follow;
    const last = f?.logs?.length ? f.logs[f.logs.length - 1] : null;
    return {
      ms_id: 990001 + i, channel: s.channel, page: s.page, brand: s.brand, name: s.name,
      owner_tag: ownerId ? `Admin_${reps.find((r) => r.id === ownerId)?.name.split(' ')[0] ?? 'Demo'}` : null, owner_id: ownerId,
      first_customer_at: at, last_customer_at: at, last_customer_text: s.text, post_id: s.ad ? String(1120000000000000 + i) : null, ad_title: s.ad,
      stage: (s.stage?.split('_')[0] as NewLeadStage | undefined) ?? null, stage_tag: s.stage ?? null,
      win, hours_left: left, silent_days: Math.floor(s.hoursAgo / 24),
      ...(f ? {
        follow_status: f.status, callback_date: f.callbackIn == null ? null : dayOf(today, f.callbackIn), interest: f.interest ?? null,
        last_contact_at: last ? logAt(today, last) : null, last_rep_name: last ? nameOf(reps, ownerId ?? meId) : null, queued: !!f.queued,
      } : {}),
      ...(s.ad ? {
        segment_category: s.seg?.[0] ?? null, segment_model: s.seg?.[1] ?? null,
        ad_match: s.campaign === '?' ? 'ambiguous' as const : s.campaign ? 'name' as const : 'none' as const,
        campaign_name: s.campaign && s.campaign !== '?' ? s.campaign : null, adset_name: s.campaign && s.campaign !== '?' ? 'Broad 25-45' : null,
        first_ad_title: s.firstAd?.[0] ?? s.ad, first_ad_at: at,
        first_campaign_name: s.firstAd ? s.firstAd[1] : s.campaign && s.campaign !== '?' ? s.campaign : null,
      } : {}),
      total_count: SEEDS.length,
    };
  });
}

/** บันทึกตัวอย่างของทุกห้อง (state.newLeadLogsDemo) — ผู้บันทึก = เจ้าของห้อง, แถว worker มี outreach_id */
export function fixtureNewLeadLogs(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadDemoLogJson[] {
  const other = otherOf(reps, meId);
  return SEEDS.flatMap((s, i) => (s.follow?.logs ?? []).map((l, j): NewLeadDemoLogJson => {
    const repId = ownerOf(s, meId, other) ?? meId;
    return {
      id: `fx-nl-${i + 1}-${j + 1}`, ms_id: String(990001 + i), type: l.type, result: l.result, note: l.note ?? null, status_after: l.status,
      due: l.dueIn == null ? null : dayOf(today, l.dueIn), rep_id: repId, rep_name: nameOf(reps, repId), logged_by: null, logged_by_name: null,
      outreach_id: l.worker ? `fx-q-${i + 1}-${j + 1}` : null, created_at: logAt(today, l),
    };
  }));
}
