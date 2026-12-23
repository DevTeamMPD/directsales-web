/* แท็บ "รอเซลล์ตอบ" (หน้า Direct Sale): คำถามของลูกค้าที่ AI ตอบจากข้อมูลไม่ได้ — ฟังก์ชันล้วน */

export interface AiQuestionJson {
  id: string; leadId: string; name: string; brand: string; ownerId: string | null; ownerName: string | null;
  question: string; quote: string | null; status: 'open' | 'answered';
  askedDate: string; answer: string | null; answeredDate: string | null; answeredBy: string | null;
}
export interface AiQuestionsJson { open: number; rows: AiQuestionJson[] }

export const ANSWER_MAX_CHARS = 1000;
export const QUOTE_MAX_CHARS = 600;
/** คำตอบที่บันทึกได้: ไม่ว่าง ไม่เกินความยาวสูงสุด */
export const canSaveAnswer = (text: string): boolean => {
  const t = text.trim();
  return t.length > 0 && t.length <= ANSWER_MAX_CHARS;
};

const dayNumber = (d: string): number => {
  const [y, m, dd] = d.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, dd) / 86400000);
};
/** "AI ถามไว้วันนี้" / "รอคำตอบมา N วัน" (วันที่เป็นข้อความเวลาไทยทั้งคู่) */
export function waitingText(askedDate: string, today: string): string {
  const n = Math.max(0, dayNumber(today) - dayNumber(askedDate));
  return n === 0 ? 'รอคำตอบตั้งแต่วันนี้' : `รอคำตอบมา ${n} วัน`;
}

/** ข้อความล่าสุดของลูกค้า (สูงสุด 2 ข้อความ เก่า→ใหม่) ที่เก็บไว้ให้เซลล์เห็นว่าลูกค้าพิมพ์ว่าอะไร */
export function customerQuote(chat: ReadonlyArray<{ at: string; who: string; text: string }>): string {
  return chat.filter((m) => m.who === 'ลูกค้า' && m.text.trim()).slice(-2)
    .map((m) => `${m.at.slice(0, 10)} ${m.text.replace(/\s+/g, ' ').trim()}`).join('\n').slice(0, QUOTE_MAX_CHARS);
}

export type LeadsTab = 'leads' | 'wait' | 'ask';
