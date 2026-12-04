import { describe, expect, it } from 'vitest';
import type { NewLeadRowJson } from '@/lib/api/types';
import {
  demoNewLeads, mapNewLead, mapNewLeadCounts, mineTabFromSearch, mineTabSearch, ownerParam, windowLabel,
} from './newLeads';

const row = (o: Partial<NewLeadRowJson>): NewLeadRowJson => ({
  ms_id: 1, channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', name: 'ลูกค้า', owner_tag: null, owner_id: null,
  first_customer_at: '2026-11-03T10:00:00+07:00', last_customer_at: '2026-11-03T10:00:00+07:00', last_customer_text: 'สนใจค่ะ',
  post_id: null, ad_title: null, win: 'open', hours_left: 140, silent_days: 1, total_count: 1, ...o,
});

describe('mapNewLead', () => {
  it('maps a row and the channel platform', () => {
    const l = mapNewLead(row({ ms_id: '77', hours_left: '23.5', channel: 'Line', name: null }));
    expect(l).toMatchObject({ msId: '77', platform: 'line', hoursLeft: 23.5, name: 'ไม่ระบุชื่อ', lastText: 'สนใจค่ะ' });
  });
  it('unknown channel → other', () => {
    expect(mapNewLead(row({ channel: 'WebChat' })).platform).toBe('website');
    expect(mapNewLead(row({ channel: 'Xyz' })).platform).toBe('other');
  });
});

describe('mapNewLeadCounts', () => {
  it('numbers from strings, null → zeros', () => {
    expect(mapNewLeadCounts({ total: '5', urgent: 2, expired: '1' })).toEqual({ total: 5, urgent: 2, expired: 1 });
    expect(mapNewLeadCounts(null)).toEqual({ total: 0, urgent: 0, expired: 0 });
  });
});

describe('windowLabel', () => {
  it('open → days left (floor)', () => {
    expect(windowLabel({ win: 'open', hoursLeft: 100, silentDays: 2 })).toEqual({ text: 'เหลือ 4 วัน', tone: 'ok' });
  });
  it('urgent ≥ 24h → days, < 24h → hours (at least 1)', () => {
    expect(windowLabel({ win: 'urgent', hoursLeft: 47.9, silentDays: 5 })).toEqual({ text: 'เหลือ 1 วัน', tone: 'urgent' });
    expect(windowLabel({ win: 'urgent', hoursLeft: 5.7, silentDays: 6 })).toEqual({ text: 'เหลือ 5 ชม.', tone: 'urgent' });
    expect(windowLabel({ win: 'urgent', hoursLeft: 0.2, silentDays: 6 })).toEqual({ text: 'เหลือ 1 ชม.', tone: 'urgent' });
  });
  it('expired and no-window channels', () => {
    expect(windowLabel({ win: 'expired', hoursLeft: -20, silentDays: 8 })).toEqual({ text: 'หลุดกรอบ', tone: 'expired' });
    expect(windowLabel({ win: 'none', hoursLeft: null, silentDays: 10 })).toEqual({ text: 'เงียบ 10 วัน', tone: 'muted' });
    expect(windowLabel({ win: 'none', hoursLeft: null, silentDays: 0 })).toEqual({ text: 'ทักวันนี้', tone: 'muted' });
  });
});

describe('ownerParam', () => {
  it('view-as wins, then admin pick, else me', () => {
    expect(ownerParam({ isAdmin: true, forUser: 'u1', pick: 'all' })).toBe('u1');
    expect(ownerParam({ isAdmin: true, forUser: null, pick: 'none' })).toBe('none');
    expect(ownerParam({ isAdmin: true, forUser: null, pick: '' })).toBe('me');
    expect(ownerParam({ isAdmin: false, forUser: null, pick: 'all' })).toBe('me');
  });
});

describe('mine tab in the URL', () => {
  it('reads ?tab=new, anything else = old', () => {
    expect(mineTabFromSearch('?tab=new')).toBe('new');
    expect(mineTabFromSearch('?rfm=Lost')).toBe('old');
    expect(mineTabFromSearch('')).toBe('old');
  });
  it('new tab = ?tab=new only, old tab = empty (BasePage owns its own query)', () => {
    expect(mineTabSearch('new')).toBe('?tab=new');
    expect(mineTabSearch('old')).toBe('');
  });
});

describe('demoNewLeads (โหมด fixture)', () => {
  const rows = [
    row({ ms_id: 1, owner_id: 'r4', win: 'open', hours_left: 100, name: 'ก' }),
    row({ ms_id: 2, owner_id: 'r4', win: 'urgent', hours_left: 10, name: 'ข' }),
    row({ ms_id: 3, owner_id: 'r1', win: 'expired', hours_left: -5, last_customer_at: '2026-10-27T10:00:00+07:00', name: 'ค' }),
    row({ ms_id: 4, owner_id: null, channel: 'Line', win: 'none', hours_left: null, last_customer_at: '2026-10-25T10:00:00+07:00', name: 'ง', brand: 'hosttail' }),
    row({ ms_id: 5, owner_id: null, win: 'expired', hours_left: -30, last_customer_at: '2026-10-26T10:00:00+07:00', name: 'จ' }),
  ];
  const base = { meId: 'r4', brand: null, window: '', q: '', page: 0 };
  it('me = own rows, sorted by time left', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'me' }).rows.map((r) => r.msId)).toEqual(['2', '1']);
  });
  it('all: open/urgent by hours, then none, then expired newest first', () => {
    const r = demoNewLeads(rows, { ...base, owner: 'all' });
    expect(r.rows.map((x) => x.msId)).toEqual(['2', '1', '4', '3', '5']);
    expect(r.total).toBe(5);
    expect(r.counts).toEqual({ total: 5, urgent: 1, expired: 2 });
  });
  it('none / rep id / window / brand / search', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'none' }).rows.map((x) => x.msId)).toEqual(['4', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'r1' }).rows.map((x) => x.msId)).toEqual(['3']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'expired' }).rows.map((x) => x.msId)).toEqual(['3', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', brand: 'hosttail' }).rows.map((x) => x.msId)).toEqual(['4']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', q: 'ค' }).rows.map((x) => x.msId)).toEqual(['3']);
  });
  it('counts ignore the window filter (chips show every bucket)', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'urgent' }).counts).toEqual({ total: 5, urgent: 1, expired: 2 });
  });
});
