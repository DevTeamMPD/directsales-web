import type { Lead, LeadStatus } from '@/lib/api/types';
import { STATUS } from '@/lib/constants';
import { releaseInfo } from './leads';

/* แถวตัวเลขสรุป + แถบสัดส่วนสถานะ บนหน้า Direct Sale — ฟังก์ชันล้วน (นับจากลีดที่หน้าแสดงอยู่ ก่อนกรองสถานะ/คำค้น) */

type L = Pick<Lead, 'status' | 'callback' | 'closedAt' | 'closedAmount' | 'dsSince' | 'owner'>;

export interface LeadSummary {
  /** ต้องดำเนินการวันนี้ = นัดวันนี้ + เลยนัด + ยังไม่ติดต่อ (ลีดเดียวกันไม่นับซ้ำ) */
  todo: number; dueToday: number; overdue: number; fresh: number;
  /** ลีดที่มีผู้ดูแลและยังไม่ปิดการขาย */
  holding: number;
  wonMonth: number; wonAmount: number;
  /** เหลือไม่เกิน RELEASE_SOON_DAYS วันก่อนระบบคืนถังกลาง */
  releasing: number;
}
export const RELEASE_SOON_DAYS = 5;

export function leadSummary(leads: ReadonlyArray<L>, today: string): LeadSummary {
  const month = today.slice(0, 7);
  const s: LeadSummary = { todo: 0, dueToday: 0, overdue: 0, fresh: 0, holding: 0, wonMonth: 0, wonAmount: 0, releasing: 0 };
  for (const l of leads) {
    if (l.status === 'won') {
      if (l.closedAt && l.closedAt.slice(0, 7) === month) { s.wonMonth++; s.wonAmount += l.closedAmount ?? 0; }
      continue;
    }
    if (!l.owner) continue;
    s.holding++;
    const due = l.callback === today, late = !!(l.callback && l.callback < today), fresh = l.status === 'new';
    if (due) s.dueToday++;
    if (late) s.overdue++;
    if (fresh) s.fresh++;
    if (due || late || fresh) s.todo++;
    const r = releaseInfo(l.dsSince, l.status, today);
    if (r && r.days <= RELEASE_SOON_DAYS) s.releasing++;
  }
  return s;
}
/** บรรทัดรองของ "ต้องดำเนินการวันนี้" — เฉพาะส่วนที่ไม่เป็น 0 */
export function todoText(s: LeadSummary): string {
  const parts = [s.overdue ? `เลยนัด ${s.overdue}` : '', s.dueToday ? `นัดวันนี้ ${s.dueToday}` : '', s.fresh ? `ยังไม่ติดต่อ ${s.fresh}` : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'ไม่มีรายการค้าง';
}

/** ลำดับและสี (ตัวแปรใน tokens.css) ของแถบสัดส่วนสถานะ */
export const DIST_ORDER: ReadonlyArray<LeadStatus> = ['new', 'following', 'callback', 'won', 'lost', 'unreachable'];
export const DIST_COLOR: Readonly<Record<LeadStatus, string>> = {
  new: 'var(--grey)', following: 'var(--info)', callback: 'var(--warn)', won: 'var(--ok)', lost: 'var(--bad)', unreachable: 'var(--violet)',
};
export interface DistSeg { status: LeadStatus; label: string; n: number; pct: number; color: string }
export function statusDist(leads: ReadonlyArray<Pick<Lead, 'status'>>): DistSeg[] {
  const total = leads.length;
  return DIST_ORDER.map((status) => {
    const n = leads.filter((l) => l.status === status).length;
    return { status, label: STATUS[status], n, pct: total ? Math.round((n * 100) / total) : 0, color: DIST_COLOR[status] };
  });
}
