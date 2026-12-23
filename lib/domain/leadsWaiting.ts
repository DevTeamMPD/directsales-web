/* แท็บ "ลูกค้ารอคำตอบ" (หน้า Direct Sale): ลีดที่ข้อความล่าสุดในห้องแชตเป็นของลูกค้า ยังไม่มีแอดมินตอบ — ฟังก์ชันล้วน */

export interface WaitingJson { at: string; date: string; text: string }
export type WaitingMap = Readonly<Record<string, WaitingJson>>;

const dayNumber = (d: string): number => {
  const [y, m, dd] = d.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, dd) / 86400000);
};
/** จำนวนวันที่ลูกค้ารอ (วันที่เป็นข้อความเวลาไทยทั้งคู่) */
export const waitingDays = (date: string, today: string): number => Math.max(0, dayNumber(today) - dayNumber(date));

/** ลีดที่ลูกค้ารอคำตอบ เรียงคนที่รอนานสุดก่อน (วันเท่ากัน = เวลาที่พิมพ์ก่อนขึ้นก่อน) */
export function waitingList<T extends { id: string }>(leads: ReadonlyArray<T>, map: WaitingMap): T[] {
  return leads.filter((l) => map[l.id]).sort((a, b) => map[a.id].at.localeCompare(map[b.id].at));
}

/** บรรทัดในช่องบันทึกล่าสุด: "ลูกค้ารอคำตอบ 3 วัน" / "ลูกค้าพิมพ์มาวันนี้ ยังไม่ได้ตอบ" */
export function waitingLine(w: WaitingJson, today: string): string {
  const n = waitingDays(w.date, today);
  return n === 0 ? 'ลูกค้าพิมพ์มาวันนี้ ยังไม่ได้ตอบ' : `ลูกค้ารอคำตอบ ${n} วัน`;
}
