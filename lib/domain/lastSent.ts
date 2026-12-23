/* ช่อง "บันทึกล่าสุด": ข้อความล่าสุดที่ระบบส่งจริง (dsales_leads_last_sent) → บรรทัด "เสนออะไร" + "ลูกค้าตอบหรือยัง" — ฟังก์ชันล้วน */

export interface LastSentJson {
  sentAt: string; sentDate: string; ai: boolean; template: string | null; offer: string | null; promo: string | null; repliedDate: string | null;
}
export type LastSent = LastSentJson;

const dayNo = (d: string): number => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000);

/** ลูกค้าเงียบกี่วันถึงควรตามต่อ (สีเตือน) */
export const NO_REPLY_WARN_DAYS = 3;

export interface SentLines {
  /** "เสนอ: … · โปร: …" (AI ร่าง) หรือ "Template: …" · null = ไม่มีข้อมูล */
  offer: string | null; ai: boolean;
  reply: { text: string; tone: 'ok' | 'warn' | 'muted' };
}
export function sentLines(s: LastSent, today: string, fmt: (d: string) => string): SentLines {
  const parts = [s.offer ? `เสนอ: ${s.offer}` : '', s.promo ? `โปร: ${s.promo}` : ''].filter(Boolean);
  const offer = parts.length ? parts.join(' · ') : s.template ? `Template: ${s.template}` : s.ai ? 'AI ร่างข้อความรายคน' : null;
  if (s.repliedDate) return { offer, ai: s.ai, reply: { text: `ลูกค้าตอบแล้ว · ${fmt(s.repliedDate)}`, tone: 'ok' } };
  const days = Math.max(0, dayNo(today) - dayNo(s.sentDate));
  return { offer, ai: s.ai, reply: { text: days === 0 ? 'ส่งวันนี้ ลูกค้ายังไม่ตอบ' : `ลูกค้ายังไม่ตอบ ${days} วัน`, tone: days >= NO_REPLY_WARN_DAYS ? 'warn' : 'muted' } };
}
