import { describe, expect, it } from 'vitest';
import type { NewLeadRowJson } from '@/lib/api/types';
import type { Rep } from '@/lib/api/types';
import {
  compareNewLeads, demoNewLeads, emptyNewLeadsText, FOLLOW_CHIPS, isDueToday, mapNewLead, mapNewLeadCounts, mineTabFromSearch, mineTabSearch, newLeadsFiltered,
  newLeadsSheetCount, ownerParam, ownerPickReps, stageDetail, STAGE_WORD, windowLabel,
} from './newLeads';

const row = (o: Partial<NewLeadRowJson>): NewLeadRowJson => ({
  ms_id: 1, channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', name: 'ลูกค้า', owner_tag: null, owner_id: null,
  first_customer_at: '2026-11-03T10:00:00+07:00', last_customer_at: '2026-11-03T10:00:00+07:00', last_customer_text: 'สนใจค่ะ',
  post_id: null, ad_title: null, stage: null, stage_tag: null, win: 'open', hours_left: 140, silent_days: 1, total_count: 1, ...o,
});

describe('mapNewLead', () => {
  it('maps a row and the channel platform', () => {
    const l = mapNewLead(row({ ms_id: '77', hours_left: '23.5', channel: 'Line', name: null }));
    expect(l).toMatchObject({ msId: '77', platform: 'line', hoursLeft: 23.5, name: 'ไม่ระบุชื่อ', chatName: '', lastText: 'สนใจค่ะ' });
    expect(mapNewLead(row({ name: '  Mild Ch. ' }))).toMatchObject({ name: 'Mild Ch.', chatName: 'Mild Ch.' });
  });
  it('last message time = Bangkok time (server sends UTC)', () => {
    const l = mapNewLead(row({ last_customer_at: '2026-11-03T02:00:00+00:00' }));
    expect(l.lastAt).toBe('2026-11-03T09:00');
    expect(l.lastMs).toBe(Date.parse('2026-11-03T02:00:00Z'));
    expect(mapNewLead(row({ last_customer_at: '2026-11-03T16:30:00.000Z' })).lastAt).toBe('2026-11-03T23:30');
  });
  it('deal stage (hot_/warm_/cold_ tag) — null when the room has none', () => {
    expect(mapNewLead(row({ stage: 'hot', stage_tag: 'hot_cfแล้วรอชำระ' }))).toMatchObject({ stage: 'hot', stageTag: 'hot_cfแล้วรอชำระ' });
    expect(mapNewLead(row({}))).toMatchObject({ stage: null, stageTag: null });
    expect(mapNewLead(row({ stage: 'HOT' as never, stage_tag: '  ' }))).toMatchObject({ stage: 'hot', stageTag: null });
    expect(mapNewLead(row({ stage: 'x' as never })).stage).toBeNull();
  });
  it('unknown channel → other', () => {
    expect(mapNewLead(row({ channel: 'WebChat' })).platform).toBe('website');
    expect(mapNewLead(row({ channel: 'Xyz' })).platform).toBe('other');
  });
});

describe('mapNewLeadCounts', () => {
  it('numbers from strings, null → zeros', () => {
    expect(mapNewLeadCounts({ total: '5', urgent: 2, expired: '1', hot: '3' })).toEqual({ total: 5, urgent: 2, expired: 1, hot: 3, todo: 0, today: 0 });
    expect(mapNewLeadCounts({ total: 5, urgent: 2, expired: 1, hot: 3, todo: '4', today: 1 })).toMatchObject({ todo: 4, today: 1 });
    expect(mapNewLeadCounts(null)).toEqual({ total: 0, urgent: 0, expired: 0, hot: 0, todo: 0, today: 0 });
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
    expect(windowLabel({ win: 'none', hoursLeft: null, silentDays: 0 })).toEqual({ text: 'ทักไม่ถึง 1 วัน', tone: 'muted' });
  });
});

describe('deal stage label', () => {
  it('detail = text after the first "_"', () => {
    expect(stageDetail('hot_cfแล้วรอชำระ')).toBe('cfแล้วรอชำระ');
    expect(stageDetail(' warm_ลูกค้ารอตัดสินใจ ')).toBe('ลูกค้ารอตัดสินใจ');
    expect(stageDetail('cold_a_b')).toBe('a_b');
    expect(stageDetail('hot_')).toBe('');
    expect(stageDetail(null)).toBe('');
  });
  it('short word for the pill', () => {
    expect([STAGE_WORD.hot, STAGE_WORD.warm, STAGE_WORD.cold]).toEqual(['Hot', 'Warm', 'Cold']);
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
  it('switching tabs only sets / deletes tab and keeps the other params', () => {
    expect(mineTabSearch('new', '')).toBe('?tab=new');
    expect(mineTabSearch('old', '?tab=new')).toBe('');
    expect(mineTabSearch('new', '?rfm=Lost&dormant=90')).toBe('?rfm=Lost&dormant=90&tab=new');
    expect(mineTabSearch('old', '?rfm=Lost&dormant=90&tab=new')).toBe('?rfm=Lost&dormant=90');
    expect(mineTabSearch('new', '?tab=new&rfm=Lost')).toBe('?tab=new&rfm=Lost');
  });
});

describe('owner picker / filtered / empty text', () => {
  const reps: Rep[] = [
    { id: 'me', name: 'Dev', initials: 'D', role: 'admin' },
    { id: 'r1', name: 'A', initials: 'A', role: 'sales', active: true },
    { id: 'r2', name: 'B', initials: 'B', role: 'sales', active: false },
    { id: 'r3', name: 'C', initials: 'C', role: 'sales' },
  ];
  it('lists active reps other than me', () => {
    expect(ownerPickReps(reps, 'me').map((r) => r.id)).toEqual(['r1', 'r3']);
  });
  it('a leftover pick is not a filter in view-as mode or for sales', () => {
    const o = { win: '', stage: '', q: '', isAdmin: true, forUser: null, pick: 'none' };
    expect(newLeadsFiltered(o)).toBe(true);
    expect(newLeadsFiltered({ ...o, forUser: 'r1' })).toBe(false);
    expect(newLeadsFiltered({ ...o, isAdmin: false })).toBe(false);
    expect(newLeadsFiltered({ ...o, forUser: 'r1', win: 'urgent' })).toBe(true);
    expect(newLeadsFiltered({ ...o, pick: '', q: 'x' })).toBe(true);
    expect(newLeadsFiltered({ ...o, isAdmin: false, stage: 'hot' })).toBe(true);
  });
  it('filter-button count = deal stage + admin owner pick', () => {
    expect(newLeadsSheetCount({ stage: '', isAdmin: false, forUser: null, pick: '' })).toBe(0);
    expect(newLeadsSheetCount({ stage: 'none', isAdmin: false, forUser: null, pick: 'all' })).toBe(1);
    expect(newLeadsSheetCount({ stage: 'hot', isAdmin: true, forUser: null, pick: 'all' })).toBe(2);
    expect(newLeadsSheetCount({ stage: '', isAdmin: true, forUser: 'r1', pick: 'all' })).toBe(0);
  });
  it('no empty-state text when loading failed', () => {
    expect(emptyNewLeadsText({ busy: true, filtered: false, failed: true })).toBe('กำลังโหลด…');
    expect(emptyNewLeadsText({ busy: false, filtered: true, failed: true })).toBe('');
    expect(emptyNewLeadsText({ busy: false, filtered: true })).toBe('ไม่พบลูกค้าใหม่ที่ตรงกับตัวกรอง');
    expect(emptyNewLeadsText({ busy: false, filtered: false })).toBe('ยังไม่มีลูกค้าใหม่ที่ทักมาใน 30 วัน');
  });
});

describe('compareNewLeads', () => {
  it('ties break on ms_id as a number (like SQL bigint)', () => {
    const a = mapNewLead(row({ ms_id: '9', win: 'open', hours_left: 50 }));
    const b = mapNewLead(row({ ms_id: '10', win: 'open', hours_left: 50 }));
    expect([b, a].sort(compareNewLeads).map((x) => x.msId)).toEqual(['9', '10']);
  });
  it('orders by the instant, whatever the offset format', () => {
    // 10:00+07 (= 03:00Z) ก่อน 04:00Z ทั้งที่ข้อความ "2026-11-03T10" > "2026-11-03T04"
    const a = mapNewLead(row({ ms_id: 1, channel: 'Line', win: 'none', hours_left: null, last_customer_at: '2026-11-03T10:00:00+07:00' }));
    const b = mapNewLead(row({ ms_id: 2, channel: 'Line', win: 'none', hours_left: null, last_customer_at: '2026-11-03T04:00:00.000Z' }));
    expect([b, a].sort(compareNewLeads).map((x) => x.msId)).toEqual(['1', '2']);
  });
});

describe('demoNewLeads (โหมด fixture)', () => {
  const rows = [
    row({ ms_id: 1, owner_id: 'r4', win: 'open', hours_left: 100, name: 'ก', stage: 'warm', stage_tag: 'warm_ลูกค้ารอตัดสินใจ' }),
    row({ ms_id: 2, owner_id: 'r4', win: 'urgent', hours_left: 10, name: 'ข', stage: 'hot', stage_tag: 'hot_cfแล้วรอชำระ' }),
    row({ ms_id: 3, owner_id: 'r1', win: 'expired', hours_left: -5, last_customer_at: '2026-10-27T10:00:00+07:00', name: 'ค', stage: 'hot', stage_tag: 'hot_รอสินค้าเข้า' }),
    row({ ms_id: 4, owner_id: null, channel: 'Line', win: 'none', hours_left: null, last_customer_at: '2026-10-25T10:00:00+07:00', name: 'ง', brand: 'hosttail' }),
    row({ ms_id: 5, owner_id: null, win: 'expired', hours_left: -30, last_customer_at: '2026-10-26T10:00:00+07:00', name: 'จ' }),
  ];
  const base = { meId: 'r4', brand: null, window: '', today: '2026-11-04', q: '', page: 0 };
  it('me = own rows, sorted by time left', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'me' }).rows.map((r) => r.msId)).toEqual(['2', '1']);
  });
  it('all: open/urgent by hours, then none, then expired newest first', () => {
    const r = demoNewLeads(rows, { ...base, owner: 'all' });
    expect(r.rows.map((x) => x.msId)).toEqual(['2', '1', '4', '3', '5']);
    expect(r.total).toBe(5);
    expect(r.counts).toEqual({ total: 5, urgent: 1, expired: 2, hot: 2, todo: 5, today: 0 });
  });
  it('none / rep id / window / brand / search', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'none' }).rows.map((x) => x.msId)).toEqual(['4', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'r1' }).rows.map((x) => x.msId)).toEqual(['3']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'expired' }).rows.map((x) => x.msId)).toEqual(['3', '5']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', brand: 'hosttail' }).rows.map((x) => x.msId)).toEqual(['4']);
    expect(demoNewLeads(rows, { ...base, owner: 'all', q: 'ค' }).rows.map((x) => x.msId)).toEqual(['3']);
    // ห้องไม่มีชื่อ: ค้นจากชื่อจริง ไม่ใช่ข้อความ "ไม่ระบุชื่อ" (เหมือน SQL)
    expect(demoNewLeads([row({ ms_id: 9, owner_id: null, name: null })], { ...base, owner: 'all', q: 'ไม่ระบุ' }).total).toBe(0);
  });
  it('counts ignore the window and stage filters (chips show every bucket)', () => {
    expect(demoNewLeads(rows, { ...base, owner: 'all', window: 'urgent', stage: 'cold' }).counts).toEqual({ total: 5, urgent: 1, expired: 2, hot: 2, todo: 5, today: 0 });
    expect(demoNewLeads(rows, { ...base, owner: 'me' }).counts.hot).toBe(1);
  });
  it('stage like p_stage: case-insensitive, none = no stage, AND with the window, keeps the clock order', () => {
    const ids = (stage: string, window = '') => demoNewLeads(rows, { ...base, owner: 'all', stage, window }).rows.map((x) => x.msId);
    expect(ids('hot')).toEqual(['2', '3']);
    expect(ids(' HOT ')).toEqual(['2', '3']);
    expect(ids('warm')).toEqual(['1']);
    expect(ids('cold')).toEqual([]);
    expect(ids('none')).toEqual(['4', '5']);
    expect(ids('hot', 'expired')).toEqual(['3']);
    expect(ids('none', 'urgent')).toEqual([]);
    expect(demoNewLeads(rows, { ...base, owner: 'all', stage: 'hot' }).total).toBe(2);
  });
});

describe('follow status (สถานะติดตามของลูกค้าใหม่)', () => {
  const today = '2026-11-04';
  const rows = [
    row({ ms_id: 1, owner_id: 'r4', win: 'open', hours_left: 100, follow_status: 'callback', callback_date: '2026-11-04',
      interest: ' คอก ', last_contact_at: '2026-11-03T09:00:00Z', last_rep_name: ' Dev MPD ' }),
    row({ ms_id: 2, owner_id: 'r4', win: 'urgent', hours_left: 10 }),
    row({ ms_id: 3, owner_id: 'r4', win: 'urgent', hours_left: 5, follow_status: 'lost', last_contact_at: '2026-11-01T09:00:00Z' }),
    row({ ms_id: 4, owner_id: 'r4', channel: 'Line', win: 'none', hours_left: null, follow_status: 'unreachable', last_contact_at: '2026-11-02T09:00:00Z' }),
    row({ ms_id: 5, owner_id: 'r4', win: 'open', hours_left: 50, follow_status: 'won' }),
    row({ ms_id: 6, owner_id: 'r4', channel: 'Line', win: 'none', hours_left: null, follow_status: 'callback', callback_date: '2026-11-02', queued: true }),
  ];
  const base = { owner: 'me', meId: 'r4', brand: null, window: '', q: '', page: 0, today };
  const ids = (o: { follow?: string; window?: string } = {}) => demoNewLeads(rows, { ...base, ...o }).rows.map((x) => x.msId);
  it('maps the follow fields (no log = new)', () => {
    expect(mapNewLead(rows[0])).toMatchObject({
      followStatus: 'callback', callbackDate: '2026-11-04', interest: 'คอก', lastContactAt: '2026-11-03T16:00', lastRepName: 'Dev MPD', queued: false,
    });
    expect(mapNewLead(rows[5]).queued).toBe(true);
    expect(mapNewLead(row({}))).toMatchObject({
      followStatus: 'new', callbackDate: null, interest: null, lastContactAt: null, lastContactMs: 0, lastRepName: null, queued: false,
    });
    expect(mapNewLead(row({ follow_status: 'x' as never })).followStatus).toBe('new');
  });
  it('won rooms leave the list; lost / unreachable go last, latest contact first', () => {
    expect(ids()).toEqual(['2', '1', '6', '4', '3']);
  });
  it('follow chips: todo = new, today = callback due today or overdue, closed = lost + unreachable', () => {
    expect(ids({ follow: 'todo' })).toEqual(['2']);
    expect(ids({ follow: 'today' })).toEqual(['1', '6']);
    expect(ids({ follow: 'CLOSED' })).toEqual(['4', '3']);
    expect(isDueToday(mapNewLead(rows[0]), '2026-11-03')).toBe(false);
  });
  it('clock chips skip closed rooms; counts skip won and closed rooms in urgent / expired', () => {
    expect(ids({ window: 'urgent' })).toEqual(['2']);
    expect(ids({ window: 'expired' })).toEqual([]);
    expect(demoNewLeads(rows, base).counts).toEqual({ total: 5, urgent: 1, expired: 0, hot: 0, todo: 1, today: 2 });
  });
  it('follow chips: labels and counts', () => {
    expect(FOLLOW_CHIPS.map((c) => [c.value, c.label, c.count])).toEqual([
      ['todo', 'ยังไม่ได้ตาม', 'todo'], ['today', 'นัดวันนี้', 'today'], ['closed', 'ไม่สนใจ/ติดต่อไม่ได้', null],
    ]);
    expect(newLeadsFiltered({ win: '', stage: '', follow: 'todo', q: '', isAdmin: false, forUser: null, pick: '' })).toBe(true);
    expect(newLeadsFiltered({ win: '', stage: '', follow: '', q: '', isAdmin: false, forUser: null, pick: '' })).toBe(false);
  });
});

describe('ad segment + campaign (plan 2)', () => {
  it('maps segment / campaign fields; missing fields = empty', () => {
    const l = mapNewLead(row({
      post_id: '1_2', ad_title: 'VDO3', segment_category: 'Baby Fence (คอกกั้นเด็ก)', segment_model: 'Homie', ad_match: 'spend',
      campaign_name: 'C fence', adset_name: 'S1', first_ad_title: 'VDO1', first_ad_at: '2026-11-01T03:00:00Z', first_campaign_name: 'C old',
    }));
    expect(l).toMatchObject({
      segmentCategory: 'Baby Fence (คอกกั้นเด็ก)', segmentModel: 'Homie', campaign: 'C fence', adset: 'S1',
      firstAdTitle: 'VDO1', firstAdAt: '2026-11-01T10:00', firstCampaign: 'C old',
    });
    expect(mapNewLead(row({ ad_title: 'X', ad_match: 'ambiguous', campaign_name: null }))).toMatchObject({ campaign: 'ระบุไม่ได้' });
    expect(mapNewLead(row({}))).toMatchObject({ segmentCategory: null, segmentModel: null, campaign: '', adset: '', firstAdTitle: null, firstCampaign: '' });
  });
  it('category filter counts as a filter and in the sheet', () => {
    const o = { win: '', stage: '', q: '', isAdmin: false, forUser: null, pick: '' };
    expect(newLeadsFiltered({ ...o, category: 'none' })).toBe(true);
    expect(newLeadsSheetCount({ stage: 'hot', category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', isAdmin: false, forUser: null, pick: '' })).toBe(2);
  });
  it('demo: category filter (case-insensitive, none = no segment)', () => {
    const rows = [
      row({ ms_id: 1, owner_id: 'me', segment_category: 'Baby Fence (คอกกั้นเด็ก)', segment_model: 'Homie' }),
      row({ ms_id: 2, owner_id: 'me', segment_category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)' }),
      row({ ms_id: 3, owner_id: 'me' }),
    ];
    const f = { owner: 'me', meId: 'me', brand: null, window: '', today: '2026-11-04', q: '', page: 0 };
    expect(demoNewLeads(rows, { ...f, category: 'baby fence (คอกกั้นเด็ก)' }).rows.map((l) => l.msId)).toEqual(['1']);
    expect(demoNewLeads(rows, { ...f, category: 'none' }).rows.map((l) => l.msId)).toEqual(['3']);
    expect(demoNewLeads(rows, f).total).toBe(3);
  });
});
