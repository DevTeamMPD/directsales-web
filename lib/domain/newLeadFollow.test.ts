import { describe, expect, it } from 'vitest';
import type { NewLeadDemoLogJson, NewLeadRowJson, Rep, Template } from '@/lib/api/types';
import {
  buildNlLog, demoNewLeadHistory, demoNewLeadLog, demoNewLeadPreview, demoNewLeadSend, demoNowIso, initialNlLogForm, lastContactText, mapNlLog,
  NL_STATUS_OPTIONS, nlDefaultBrand, nlLogDoneText, nlPageCheck, nlSendDoneText, nlSetPage, nlSkipText, nlToggle, nlWho, splitNlPreview, validateNlLog,
} from './newLeadFollow';
import { isDueToday, mapNewLead } from './newLeads';

const today = '2026-11-04';
const at = (hoursAgo: number) => new Date(Date.parse(`${today}T12:00:00+07:00`) - hoursAgo * 3600_000).toISOString();
const row = (o: Partial<NewLeadRowJson>): NewLeadRowJson => ({
  ms_id: 1, channel: 'Facebook', page: 'Bebeplayofficial', brand: 'bebeplay', name: 'ลูกค้า', owner_tag: 'Admin_Dev', owner_id: 'r4',
  first_customer_at: at(20), last_customer_at: at(20), last_customer_text: 'สนใจค่ะ', post_id: null, ad_title: null, stage: null, stage_tag: null,
  win: 'open', hours_left: 148, silent_days: 0, total_count: 1, ...o,
});
const reps: Rep[] = [
  { id: 'r1', name: 'อาทิตยา คชสร', initials: 'อค', role: 'sales' },
  { id: 'r4', name: 'Dev MPD', initials: 'DE', role: 'admin' },
];
const tpl = (o: Partial<Template> = {}): Template => ({
  id: 't1', brand: 'bebeplay', name: 'ทักลูกค้าใหม่', body: 'สวัสดี {ชื่อ} {ร้าน} {โฆษณา}', active: true, updated_at: null, ...o,
});

describe('log form (popup บันทึกของลูกค้าใหม่)', () => {
  const l = mapNewLead(row({ follow_status: 'callback', callback_date: '2026-11-05', interest: 'คอก Homie' }));
  it('starts from the room: new / won → following, future callback kept, interest kept, closed date = today', () => {
    expect(initialNlLogForm(l, 'call', today)).toEqual({
      type: 'call', result: 'คุยแล้ว', status: 'callback', callback: '2026-11-05', interest: 'คอก Homie', bills: '', amount: '', closed: today, note: '',
    });
    expect(initialNlLogForm(mapNewLead(row({})), 'chat', today)).toMatchObject({ type: 'chat', result: 'ตอบกลับแล้ว', status: 'following', callback: '' });
    expect(initialNlLogForm(mapNewLead(row({ follow_status: 'callback', callback_date: '2026-11-01' })), 'chat', today).callback).toBe('');
    expect(NL_STATUS_OPTIONS.map(([v]) => v)).toEqual(['following', 'callback', 'won', 'lost', 'unreachable']);
  });
  it('validates like the RPC: callback date, lost note, non-negative amount', () => {
    const f = initialNlLogForm(mapNewLead(row({})), 'chat', today);
    expect(validateNlLog({ ...f, status: 'callback', callback: '' }, today)).toEqual({ msg: 'เลือกวันที่นัดติดต่อก่อนบันทึก', field: 'callback' });
    expect(validateNlLog({ ...f, status: 'callback', callback: '2026-11-03' }, today)).toEqual({ msg: 'วันที่นัดติดต่อต้องไม่ย้อนหลัง', field: 'callback' });
    expect(validateNlLog({ ...f, status: 'lost', note: '  ' }, today)).toEqual({ msg: 'ใส่เหตุผลในหมายเหตุก่อนบันทึก', field: 'note' });
    expect(validateNlLog({ ...f, status: 'won', amount: '-1' }, today)).toEqual({ msg: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ', field: 'amount' });
    expect(validateNlLog({ ...f, status: 'won' }, today)).toBeNull(); // บิล/ยอดไม่บังคับ
    expect(validateNlLog({ ...f, status: 'unreachable' }, today)).toBeNull();
  });
  it('validation edge cases: non-numeric amount, zero amount, callback today, old callback ignored off-callback', () => {
    const f = initialNlLogForm(mapNewLead(row({})), 'chat', today);
    expect(validateNlLog({ ...f, status: 'won', amount: 'abc' }, today)).toEqual({ msg: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ', field: 'amount' });
    expect(validateNlLog({ ...f, status: 'won', amount: '0' }, today)).toBeNull();
    expect(validateNlLog({ ...f, status: 'callback', callback: today }, today)).toBeNull();
    expect(validateNlLog({ ...f, status: 'following', callback: '2026-11-01' }, today)).toBeNull();
    expect(isDueToday(mapNewLead(row({ follow_status: 'callback', callback_date: '2026-11-01' })), '')).toBe(false);
  });
  it('builds the RPC input: won keeps bills / amount / date (empty bills = null keeps the old ones), other statuses send none', () => {
    const f = initialNlLogForm(mapNewLead(row({})), 'call', today);
    expect(buildNlLog({ ...f, status: 'won', bills: '312345, 312399', amount: '1290', note: ' โอนแล้ว ' }, '990001')).toEqual({
      msId: '990001', type: 'call', result: 'คุยแล้ว', note: 'โอนแล้ว', status: 'won', callback: null, interest: '',
      bills: ['312345', '312399'], amount: 1290, closedAt: today,
    });
    expect(buildNlLog({ ...f, status: 'callback', callback: '2026-11-06', bills: '9', amount: '5' }, '1')).toMatchObject({
      status: 'callback', callback: '2026-11-06', bills: [], amount: null, closedAt: null,
    });
    expect(buildNlLog({ ...f, status: 'won' }, '1')).toMatchObject({ bills: null, amount: null, closedAt: today });
    expect(buildNlLog({ ...f, status: 'won', bills: ' , ' }, '1').bills).toBeNull();
    expect(buildNlLog({ ...f, status: 'won', closed: '' }, '1').closedAt).toBeNull();
    expect(nlLogDoneText('won')).toBe('ปิดการขายแล้ว ห้องนี้ออกจากรายการลูกค้าใหม่');
    expect(nlLogDoneText('following')).toBe('บันทึกแล้ว');
  });
  it('re-logging a room that is already won: close date left at the default = null (DB keeps the old one), edited date is sent', () => {
    const f = initialNlLogForm(mapNewLead(row({ follow_status: 'won' })), 'chat', today);
    expect(f.closed).toBe(today);
    const won = { followStatus: 'won', today } as const;
    expect(buildNlLog({ ...f, status: 'won' }, '1', won).closedAt).toBeNull();
    expect(buildNlLog({ ...f, status: 'won', closed: '2026-11-01' }, '1', won).closedAt).toBe('2026-11-01');
    expect(buildNlLog({ ...f, status: 'won' }, '1', { followStatus: 'following', today }).closedAt).toBe(today);
    expect(buildNlLog({ ...f, status: 'following' }, '1', won).closedAt).toBeNull();
  });
  it('last contact line', () => {
    expect(lastContactText(mapNewLead(row({ last_contact_at: '2026-11-03T09:00:00Z', last_rep_name: 'Dev MPD' })))).toBe('ติดต่อล่าสุด: Dev MPD · 3/11/2026 16:00');
    expect(lastContactText(mapNewLead(row({})))).toBe('');
  });
});

describe('send preview (โหมด fixture แบบเดียวกับ dsales_new_lead_send_plan)', () => {
  const rows = [
    row({ ms_id: 1, name: 'แพรวา', ad_title: 'VDO3' }),
    row({ ms_id: 2, name: 'Mild', last_customer_at: at(200) }),
    row({ ms_id: 3, name: 'Nok', queued: true }),
    row({ ms_id: 4, name: 'แม่ข้าวปั้น', channel: 'Line', last_customer_at: at(240), win: 'none', hours_left: null }),
    row({ ms_id: 5, name: 'Ton', owner_id: 'r1', brand: 'hosttail', page: 'Host Tail' }),
    row({ ms_id: 6, name: 'Ploy', follow_status: 'won' }),
  ];
  const opt = { template: tpl(), text: '', actor: 'r4', any: false, admin: true, today };
  it('skip reasons in RPC order, sendable rooms first then by ms_id, messages rendered', () => {
    const p = demoNewLeadPreview(rows, ['1', '2', '3', '4', '5', '6', '9', '1'], opt);
    expect(p.map((r) => [String(r.ms_id), r.skip])).toEqual([
      ['1', null], ['4', null], ['2', 'window_closed'], ['3', 'already_queued'], ['5', 'not_owner'], ['6', 'closed'], ['9', 'not_found'],
    ]);
    expect(p[0].message).toBe('สวัสดี แพรวา Bebeplayofficial VDO3');
    expect(p[1].message).toBe('สวัสดี แม่ข้าวปั้น Bebeplayofficial ');
    expect(p.filter((r) => r.skip).every((r) => r.message === null)).toBe(true);
    expect(p.find((r) => r.ms_id === 5)).toEqual({
      ms_id: 5, name: null, brand: null, page: null, provider: null, chat_name: null, message: null, skip: 'not_owner',
    });
    expect(splitNlPreview(p)).toMatchObject({ send: [{ ms_id: 1 }, { ms_id: 4 }] });
  });
  it("sales reps can't see other reps' rooms: unknown room = not_owner, not-owned room shows only ms_id + skip", () => {
    const p = demoNewLeadPreview(rows, ['5', '9'], { ...opt, admin: false });
    expect(p.map((r) => [r.ms_id, r.skip])).toEqual([[5, 'not_owner'], [9, 'not_owner']]);
    expect(p[0].name).toBeNull();
    expect(p[0].brand).toBeNull();
    expect(demoNewLeadPreview(rows, ['9'], { ...opt, any: true })[0].skip).toBe('not_found');
  });
  it('typed text wins over the template; wrong brand only with a template; admin may send to any room', () => {
    expect(demoNewLeadPreview(rows, ['5'], { ...opt, any: true })[0].skip).toBe('wrong_brand');
    expect(demoNewLeadPreview(rows, ['5'], { ...opt, any: true, template: null, text: 'ทดสอบ {ชื่อ}' })[0]).toMatchObject({ skip: null, message: 'ทดสอบ Ton' });
    expect(demoNewLeadPreview(rows, ['2'], { ...opt, windowHours: 240 })[0].skip).toBeNull();
    expect(nlSkipText('window_closed')).toBe('เลยกรอบส่งของ Meta (ลูกค้าทักเกิน 7 วัน)');
    expect(nlSkipText('weird')).toBe('ส่งไม่ได้');
    expect(nlSkipText(null)).toBe('');
  });
  it('send marks the rooms queued and reports the skipped ones', () => {
    const p = demoNewLeadPreview(rows, ['1', '2', '3'], opt);
    const r = demoNewLeadSend(rows, p);
    expect(r.result).toEqual({ batch_id: 'demo-batch', queued: 1, skipped: [{ ms_id: 2, reason: 'window_closed' }, { ms_id: 3, reason: 'already_queued' }] });
    expect(r.rows.find((x) => x.ms_id === 1)?.queued).toBe(true);
    expect(r.rows.find((x) => x.ms_id === 2)?.queued).toBeUndefined();
    expect(nlSendDoneText(r.result)).toBe('เข้าคิวส่งข้อความ 1 ห้อง · ข้าม 2 ห้อง');
    expect(nlSendDoneText({ queued: 3, skipped: [] })).toBe('เข้าคิวส่งข้อความ 3 ห้อง');
    expect(demoNewLeadSend(rows, demoNewLeadPreview(rows, ['3'], opt)).result.batch_id).toBeNull();
  });
  it('keeps an older LINE room eligible for sending after it is marked lost', () => {
    const lost = row({ channel: 'Line', last_customer_at: at(31 * 24), win: 'none', hours_left: null, follow_status: 'lost' });
    const preview = demoNewLeadPreview([lost], ['1'], opt);
    expect(preview).toMatchObject([{ ms_id: 1, skip: null }]);
    const { result, rows } = demoNewLeadSend([lost], preview);
    expect(result).toMatchObject({ queued: 1, skipped: [] });
    expect(rows[0]).toMatchObject({ queued: true, follow_status: 'lost' });
  });
  it('default brand = most rooms of the selection (tie → Bebeplay)', () => {
    expect(nlDefaultBrand([{ brand: 'hosttail' }, { brand: 'hosttail' }, { brand: 'bebeplay' }])).toBe('hosttail');
    expect(nlDefaultBrand([{ brand: 'hosttail' }, { brand: 'bebeplay' }])).toBe('bebeplay');
    expect(nlDefaultBrand([])).toBe('bebeplay');
  });
});

describe('selection (ช่องเลือกในแถว)', () => {
  const a = mapNewLead(row({ ms_id: 1 })), b = mapNewLead(row({ ms_id: 2 }));
  it('toggle / page / page state', () => {
    const one = nlToggle(new Map(), a);
    expect([...one.keys()]).toEqual(['1']);
    expect(nlPageCheck(one, [a, b])).toBe('some');
    const all = nlSetPage(one, [a, b], true);
    expect(nlPageCheck(all, [a, b])).toBe('all');
    expect(nlPageCheck(nlSetPage(all, [a, b], false), [a, b])).toBe('none');
    expect(nlToggle(one, a).size).toBe(0);
  });
});

describe('fixture log + history', () => {
  it('who: own room / admin on a rep room / view-as / room without owner', () => {
    const t = '2026-11-04T05:00:00.000Z';
    expect(nlWho({ ownerId: 'r1', meId: 'r4', forUser: null, reps, at: t })).toEqual({ repId: 'r1', repName: 'อาทิตยา คชสร', byId: 'r4', byName: 'Dev MPD', at: t });
    expect(nlWho({ ownerId: 'r4', meId: 'r4', forUser: null, reps, at: t })).toMatchObject({ repId: 'r4', byId: null, byName: null });
    expect(nlWho({ ownerId: 'r1', meId: 'r4', forUser: 'r1', reps, at: t })).toMatchObject({ repId: 'r1', byId: 'r4' });
    expect(nlWho({ ownerId: null, meId: 'r4', forUser: null, reps, at: t })).toMatchObject({ repId: 'r4', byId: null });
    expect(demoNowIso(today, new Date('2026-12-04T03:15:00Z'))).toBe('2026-11-04T03:15:00.000Z');
  });
  it('log updates the row and appends to the history (newest first)', () => {
    const rows = [row({ ms_id: 7, interest: 'คอก' })];
    const old: NewLeadDemoLogJson[] = [{
      id: 'x1', ms_id: '7', type: 'chat', result: 'ตอบกลับแล้ว', note: null, status_after: 'following', due: null, rep_id: 'r4', rep_name: 'Dev MPD',
      logged_by: null, logged_by_name: null, outreach_id: null, created_at: '2026-11-03T03:00:00.000Z',
    }];
    const f = initialNlLogForm(mapNewLead(rows[0]), 'call', today);
    const who = nlWho({ ownerId: 'r4', meId: 'r4', forUser: null, reps, at: '2026-11-04T04:00:00.000Z' });
    const out = demoNewLeadLog(rows, old, buildNlLog({ ...f, status: 'callback', callback: '2026-11-06', interest: '' }, '7'), who);
    expect(out.rows[0]).toMatchObject({
      follow_status: 'callback', callback_date: '2026-11-06', interest: 'คอก', last_contact_at: '2026-11-04T04:00:00.000Z', last_rep_name: 'Dev MPD',
    });
    const h = demoNewLeadHistory(out.logs, '7');
    expect(h.map((x) => x.status_after)).toEqual(['callback', 'following']);
    expect(h[0]).toMatchObject({ type: 'call', result: 'คุยแล้ว', note: null, due: '2026-11-06', rep_id: 'r4', logged_by: null });
    expect(mapNlLog(h[0])).toMatchObject({ statusAfter: 'callback', due: '2026-11-06', repName: 'Dev MPD', byName: null, worker: false, at: '2026-11-04T11:00' });
    expect(demoNewLeadHistory(out.logs, '8')).toEqual([]);
  });
});
