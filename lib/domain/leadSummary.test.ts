import { describe, expect, it } from 'vitest';
import { leadSummary, statusDist, todoText } from './leadSummary';

const T = '2026-12-23';
const lead = (o: Partial<Parameters<typeof leadSummary>[0][number]>) => ({ status: 'following' as const, callback: null, closedAt: null, closedAmount: null, dsSince: null, owner: 'me', ...o });

describe('lead summary strip', () => {
  it('counts work due today once per lead, and leaves out won / unowned leads', () => {
    const s = leadSummary([
      lead({ status: 'new' }),
      lead({ status: 'callback', callback: T }),
      lead({ status: 'callback', callback: '2026-12-20' }),
      lead({ status: 'new', callback: T }), // ทั้งใหม่ทั้งนัดวันนี้ = นับ todo ครั้งเดียว
      lead({ status: 'following', callback: '2026-12-30' }),
      lead({ status: 'new', owner: null }),
      lead({ status: 'won', closedAt: '2026-12-05', closedAmount: 3490 }),
      lead({ status: 'won', closedAt: '2026-11-30', closedAmount: 999 }),
      lead({ status: 'won', closedAt: '2026-12-10', closedAmount: null }),
    ], T);
    expect(s).toMatchObject({ todo: 4, dueToday: 2, overdue: 1, fresh: 2, holding: 5, wonMonth: 2, wonAmount: 3490 });
    expect(todoText(s)).toBe('เลยนัด 1 · นัดวันนี้ 2 · ยังไม่ติดต่อ 2');
    expect(todoText(leadSummary([], T))).toBe('ไม่มีรายการค้าง');
  });
  it('counts leads close to the automatic release', () => {
    const s = leadSummary([
      lead({ dsSince: '2026-11-25T03:00:00Z' }), // 28 วัน → เหลือ 2
      lead({ dsSince: '2026-12-15T03:00:00Z' }), // เหลือ 22
      lead({ status: 'won', dsSince: '2026-11-25T03:00:00Z', closedAt: '2026-12-01' }),
    ], T);
    expect(s.releasing).toBe(1);
  });
  it('statusDist keeps a fixed order and whole percentages', () => {
    const d = statusDist([{ status: 'new' }, { status: 'callback' }, { status: 'callback' }, { status: 'won' }]);
    expect(d.map((x) => [x.status, x.n, x.pct])).toEqual([['new', 1, 25], ['following', 0, 0], ['callback', 2, 50], ['won', 1, 25], ['lost', 0, 0], ['unreachable', 0, 0]]);
    expect(d[2].label).toBe('รอติดต่อ');
    expect(statusDist([]).every((x) => x.pct === 0)).toBe(true);
  });
});
