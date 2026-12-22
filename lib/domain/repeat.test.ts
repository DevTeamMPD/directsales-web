import { describe, expect, it } from 'vitest';
import {
  BAR_DUE_AT, barPct, cycleText, daysSince, draftPlan, mapRepeat, mergeKept, mapRepeatCounts, repeatStatus, timesText, type RepeatRow,
} from './repeat';

describe('repeat purchase due list', () => {
  it('maps the RPC json', () => {
    expect(mapRepeat({ product: null, times: '4', cycleDays: '30', last: '2026-11-01', dueIn: '-5' })).toEqual({ product: '—', times: 4, cycleDays: 30, last: '2026-11-01', dueIn: -5 });
    expect(mapRepeatCounts({ total: '5', over: 3, today: 1, soon: '1' })).toEqual({ total: 5, over: 3, today: 1, soon: 1 });
    expect(mapRepeatCounts(null)).toEqual({ total: 0, over: 0, today: 0, soon: 0 });
  });
  it('status follows where the customer is in the cycle', () => {
    expect(repeatStatus({ dueIn: 3, cycleDays: 28 })).toEqual({ text: 'อีก 3 วันถึงรอบ', cls: 's-following' });
    expect(repeatStatus({ dueIn: 0, cycleDays: 45 })).toEqual({ text: 'ถึงรอบวันนี้', cls: 's-won' });
    expect(repeatStatus({ dueIn: -6, cycleDays: 21 })).toEqual({ text: 'เลยรอบ 6 วัน', cls: 's-callback' });
    expect(repeatStatus({ dueIn: -22, cycleDays: 30 })).toEqual({ text: 'เลยรอบ 22 วัน', cls: 's-lost' });
  });
  it('bar: the due mark sits at two thirds, the fill is capped', () => {
    expect(daysSince({ dueIn: -22, cycleDays: 30 })).toBe(52);
    expect(barPct({ dueIn: 0, cycleDays: 45 })).toBe(BAR_DUE_AT);
    expect(barPct({ dueIn: 7, cycleDays: 28 })).toBeLessThan(BAR_DUE_AT);
    expect(barPct({ dueIn: -60, cycleDays: 30 })).toBe(100);
    expect(barPct({ dueIn: 30, cycleDays: 30 })).toBe(4);
    expect(cycleText(30)).toBe('ทุก 30 วัน');
    expect(timesText(7)).toBe('ซื้อมาแล้ว 7 ครั้ง');
  });
  it('draftPlan: existing leads are ready, unclaimed rows need a claim, others are skipped', () => {
    const rows = [
      { phone: '081', name: 'A', leadId: 'L1', mine: true, taken: 'me', brands: ['hosttail'] },
      { phone: '082', name: 'B', leadId: null, mine: true, taken: 'me', brands: ['hosttail'] },
      { phone: '083', name: 'C', leadId: null, mine: false, taken: null, brands: [] },
      { phone: '084', name: 'D', leadId: 'L4', mine: false, taken: 'other', brands: ['bebeplay'] },
    ];
    const p = draftPlan(rows, '');
    expect(p.ready).toEqual([{ id: 'L1', name: 'A' }]);
    expect(p.claim).toEqual([{ phone: '082', name: 'B', brand: 'hosttail' }]);
    expect(p.skipped).toHaveLength(2);
    expect(draftPlan(rows, 'bebeplay').claim.map((c) => [c.phone, c.brand])).toEqual([['082', 'bebeplay'], ['083', 'bebeplay']]);
  });
  it('mergeKept keeps rows claimed on this page after the server list drops them', () => {
    const row = (phone: string, dueIn: number, leadId: string | null = null): RepeatRow => ({
      id: phone, name: phone, phone, segment: '', ltv: null, orders: null, last: null, brands: [], chat: '', leadId, mine: !!leadId, noCall: false,
      takenName: '', taken: leadId ? 'me' : null, dormantDays: null, ownerTag: null, chatRooms: [], chatBrands: [],
      repeat: { product: 'p', times: 3, cycleDays: 30, last: '2026-11-01', dueIn },
    });
    const out = mergeKept([row('a', -5), row('c', 2)], [row('b', -20, 'L2'), row('c', 2, 'L3')]);
    expect(out.map((r) => [r.phone, r.leadId])).toEqual([['b', 'L2'], ['a', null], ['c', 'L3']]);
    expect(mergeKept([row('a', -5)], [])).toHaveLength(1);
  });
});
