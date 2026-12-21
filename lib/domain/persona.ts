import type { PersonaChild, PersonaJson, PersonaPet, PersonaWarranty } from '@/lib/api/types';

/** อายุจากจำนวนเดือน: 5 → "5 เดือน", 26 → "2 ปี 2 เดือน" */
export function ageText(months: number | null): string {
  if (months == null) return 'ไม่ทราบอายุ';
  if (months < 1) return 'ไม่ถึง 1 เดือน';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} ปี` : '', m ? `${m} เดือน` : ''].filter(Boolean).join(' ');
}

export function childText(c: PersonaChild): string {
  if (c.due) {
    if (c.dueInDays == null) return 'กำลังตั้งครรภ์';
    if (c.dueInDays === 0) return 'กำหนดคลอดวันนี้';
    return c.dueInDays > 0 ? `กำหนดคลอดอีก ${c.dueInDays} วัน` : `เลยกำหนดคลอด ${-c.dueInDays} วัน`;
  }
  const who = c.gender === 'male' ? 'ลูกชาย' : c.gender === 'female' ? 'ลูกสาว' : 'ลูก';
  return `${who} ${ageText(c.months)}`;
}

const SPECIES: Record<string, string> = { dog: 'สุนัข', cat: 'แมว', other: 'สัตว์เลี้ยง' };

export function petText(p: PersonaPet): string {
  return [
    SPECIES[p.species ?? 'other'] ?? 'สัตว์เลี้ยง',
    p.breed,
    p.months != null ? ageText(p.months) : null,
    p.weightKg != null ? `${p.weightKg} กก.` : null,
  ].filter(Boolean).join(' · ');
}

export function warrantyText(w: PersonaWarranty): string {
  if (w.daysLeft == null) return 'ไม่มีวันหมด';
  if (w.daysLeft < 0) return 'หมดแล้ว';
  return w.daysLeft === 0 ? 'หมดวันนี้' : `เหลือ ${w.daysLeft} วัน`;
}

/** ประกันที่เหลือ ≤ 30 วัน ใช้เป็นเหตุให้ติดต่อ */
export const warrantySoon = (w: PersonaWarranty): boolean => w.daysLeft != null && w.daysLeft >= 0 && w.daysLeft <= 30;

/** มีข้อมูลที่ช่วยการขายไหม (สมาชิกที่สมัครแล้วไม่กรอกอะไร = false) */
export const hasPersonaInfo = (p: PersonaJson): boolean =>
  p.children.length > 0 || p.pets.length > 0 || p.warranties.length > 0 || p.gender != null || p.province != null;
