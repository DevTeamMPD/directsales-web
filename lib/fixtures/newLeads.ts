import type { NewLeadRowJson, NewLeadStage, NewLeadWindow, Rep } from '@/lib/api/types';

// โหมด fixture ของแท็บ "ลูกค้าใหม่": ห้องตัวอย่างคงที่ เวลาอ้างอิง "ตอนเที่ยงของวันนี้" ของ fixture (today = 2026-11-04)
// ครบทุกสถานะ: open / urgent (วันและชั่วโมง) / expired / none (LINE) และเจ้าของ: ตัวเอง, เซลล์อื่น, ไม่มี tag
// สถานะดีล (tag hot_/warm_/cold_ ใน JST): Dev MPD มี hot (ห้องเร่งด่วน) / warm / cold และห้องที่ยังไม่มีสถานะ · ห้องไม่มี tag มี hot 1 ห้อง

interface Seed {
  name: string; channel: string; page: string; brand: string | null; owner: 'me' | 'other' | null; hoursAgo: number; text: string; ad: string | null;
  stage?: string;
}
const SEEDS: ReadonlyArray<Seed> = [
  { name: 'คุณแพรวา', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 20, text: 'สนใจคอก Homie ไซซ์ 180 ค่ะ', ad: 'VDO3', stage: 'warm_ลูกค้ารอตัดสินใจ' },
  { name: 'Mild Ch.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 150, text: 'ผ่อนบัตรได้ไหมคะ', ad: 'VDO น้องอคิณ แม่มุ่ย', stage: 'hot_cfแล้วรอชำระ' },
  { name: 'Nok Natcha', channel: 'Instagram', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 130, text: 'ขอราคาเก้าอี้หัดนั่ง', ad: null },
  { name: 'แม่น้องข้าวปั้น', channel: 'Line', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 240, text: 'เดี๋ยวขอปรึกษาสามีก่อนนะคะ', ad: null },
  { name: 'Ploy P.', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: 'me', hoursAgo: 200, text: 'ขอดูรูปสีเทาค่ะ', ad: 'VDO-ปอม', stage: 'cold_ลูกค้าสนใจสินค้า' },
  { name: 'Ton Thanakorn', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: 'other', hoursAgo: 40, text: 'คอกแมวมีไซซ์ใหญ่ไหม', ad: 'แมวคุณปัง' },
  { name: 'Jenny Kh.', channel: 'Facebook', page: 'Host Tail', brand: 'hosttail', owner: null, hoursAgo: 160, text: 'ส่งต่างจังหวัดไหมคะ', ad: 'VDO-บิชอง' },
  { name: 'Bew Siri', channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', owner: null, hoursAgo: 10, text: 'มีหน้าร้านไหมคะ', ad: 'C30101_คอก Hug Bear Set', stage: 'hot_รอสินค้าเข้า' },
];

const WINDOW_H = 7 * 24, URGENT_H = 2 * 24;
const FB = new Set(['Facebook', 'Instagram']);

export function fixtureNewLeads(today: string, reps: ReadonlyArray<Rep>, meId: string): NewLeadRowJson[] {
  const noon = new Date(`${today}T12:00:00+07:00`).getTime();
  const other = reps.find((r) => r.id !== meId)?.id ?? null;
  return SEEDS.map((s, i) => {
    const at = new Date(noon - s.hoursAgo * 3600_000).toISOString();
    const left = FB.has(s.channel) ? WINDOW_H - s.hoursAgo : null;
    const win: NewLeadWindow = left === null ? 'none' : left <= 0 ? 'expired' : left <= URGENT_H ? 'urgent' : 'open';
    const ownerId = s.owner === 'me' ? meId : s.owner === 'other' ? other : null;
    return {
      ms_id: 990001 + i, channel: s.channel, page: s.page, brand: s.brand, name: s.name,
      owner_tag: ownerId ? `Admin_${reps.find((r) => r.id === ownerId)?.name.split(' ')[0] ?? 'Demo'}` : null, owner_id: ownerId,
      first_customer_at: at, last_customer_at: at, last_customer_text: s.text, post_id: s.ad ? String(1120000000000000 + i) : null, ad_title: s.ad,
      stage: (s.stage?.split('_')[0] as NewLeadStage | undefined) ?? null, stage_tag: s.stage ?? null,
      win, hours_left: left, silent_days: Math.floor(s.hoursAgo / 24), total_count: SEEDS.length,
    };
  });
}
