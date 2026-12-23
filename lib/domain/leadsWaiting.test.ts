import { describe, expect, it } from 'vitest';
import { waitingDays, waitingLine, waitingList } from './leadsWaiting';

describe('leads waiting for a reply', () => {
  const map = {
    a: { at: '2026-12-20 09:00', date: '2026-12-20', text: 'มีสีเทาไหมคะ' },
    b: { at: '2026-12-01 18:30', date: '2026-12-01', text: 'ราคาเท่าไร' },
    c: { at: '2026-12-20 08:00', date: '2026-12-20', text: 'ส่งวันไหน' },
  };
  it('waitingDays counts calendar days and never goes negative', () => {
    expect(waitingDays('2026-12-20', '2026-12-23')).toBe(3);
    expect(waitingDays('2026-12-30', '2027-01-02')).toBe(3);
    expect(waitingDays('2026-12-25', '2026-12-23')).toBe(0);
  });
  it('waitingList keeps only waiting leads, longest wait first', () => {
    const leads = [{ id: 'a' }, { id: 'x' }, { id: 'b' }, { id: 'c' }];
    expect(waitingList(leads, map).map((l) => l.id)).toEqual(['b', 'c', 'a']);
    expect(waitingList(leads, {})).toEqual([]);
  });
  it('waitingLine words today differently', () => {
    expect(waitingLine(map.a, '2026-12-23')).toBe('ลูกค้ารอคำตอบ 3 วัน');
    expect(waitingLine(map.a, '2026-12-20')).toBe('ลูกค้าพิมพ์มาวันนี้ ยังไม่ได้ตอบ');
  });
});
