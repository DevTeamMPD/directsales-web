import { describe, expect, it } from 'vitest';
import { leadJson } from '@/lib/api/test-helpers';
import type { Campaign, NewLeadDemoLogJson, NewLeadRowJson } from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG } from '@/lib/domain/rfm';
import { initialState, reducer, type AppState, type LoadedPayload } from './reducer';

const payload: LoadedPayload = {
  email: 'a@example.com', meId: 'u1', isAdmin: true, live: true, reps: [{ id: 'u1', name: 'Dev MPD', initials: 'DE', role: 'admin' }],
  campaigns: [], leads: [], customers: [], today: '2026-11-04',
  rfmConfig: DEFAULT_RFM_CONFIG.filter((s) => s.key !== 'Hot'),
};
const ready: AppState = reducer(initialState, { type: 'loaded', payload });

describe('reducer', () => {
  it('setNewLeadsDemo replaces the fixture new-lead rows and logs (ready only)', () => {
    const rows = [{ ms_id: 1 } as NewLeadRowJson];
    const logs = [{ id: 'g1', ms_id: '1' } as NewLeadDemoLogJson];
    const next = reducer(ready, { type: 'setNewLeadsDemo', rows, logs });
    expect(next.newLeadsDemo).toBe(rows);
    expect(next.newLeadLogsDemo).toBe(logs);
    const lost = reducer(ready, { type: 'sessionLost', reason: 'expired' });
    expect(reducer(lost, { type: 'setNewLeadsDemo', rows, logs })).toBe(lost);
  });
  it('loaded → ready with the loaded data', () => {
    expect(ready).toMatchObject({ phase: 'ready', meId: 'u1', isAdmin: true, today: '2026-11-04', error: '' });
  });
  it('noAccess clears data and remembers the email', () => {
    expect(reducer(ready, { type: 'noAccess', email: 'x@example.com', inactive: false }))
      .toMatchObject({ phase: 'no-access', email: 'x@example.com', reps: [], isAdmin: false });
    expect(reducer(ready, { type: 'noAccess', email: 'x@example.com', inactive: true }).phase).toBe('inactive');
  });
  it('failed keeps the message', () => {
    expect(reducer(initialState, { type: 'failed', error: 'โหลดข้อมูลจาก Supabase ไม่สำเร็จ: boom' }))
      .toMatchObject({ phase: 'error', error: 'โหลดข้อมูลจาก Supabase ไม่สำเร็จ: boom' });
  });
  it('upsertLead / patchLead / removeLead update the lead list', () => {
    let s = reducer(ready, { type: 'upsertLead', lead: leadJson({ id: 'L1' }) });
    s = reducer(s, { type: 'patchLead', id: 'L1', patch: { purchases: [{ date: '2026-10-01', bill: '1', sku: 'S', product: 'P', amount: 1, seller: null }] } });
    s = reducer(s, { type: 'upsertLead', lead: leadJson({ id: 'L1', status: 'won' }) });
    expect(s.leads).toHaveLength(1);
    expect(s.leads[0].status).toBe('won');
    expect(s.leads[0].purchases).toHaveLength(1);
    expect(reducer(s, { type: 'removeLead', id: 'L1' }).leads).toEqual([]);
  });
  it('setUi merges filters; upsertCampaign inserts then replaces', () => {
    const s = reducer(ready, { type: 'setUi', patch: { q: 'สุภาพร', status: 'won' } });
    expect(s.ui).toMatchObject({ q: 'สุภาพร', status: 'won', sort: 'due', period: { from: '', to: '', key: 'all' } });
    const c: Campaign = { id: 'c1', brand: 'bebeplay', name: 'A', note: '', start: '', end: '', claimMode: 'self', maxPerRep: null, active: true, criteria: [] };
    const s2 = reducer(reducer(s, { type: 'upsertCampaign', campaign: c }), { type: 'upsertCampaign', campaign: { ...c, name: 'B' } });
    expect(s2.campaigns).toEqual([{ ...c, name: 'B' }]);
  });
  it('failed after ready is ignored — errors while using a page go to the toast', () => {
    expect(reducer(ready, { type: 'failed', error: 'boom' })).toBe(ready);
  });
  it('data-mutating actions are ignored unless phase is ready (no repopulation after sessionLost/noAccess)', () => {
    const lost = reducer(ready, { type: 'sessionLost', reason: 'expired' });
    expect(reducer(lost, { type: 'upsertLead', lead: leadJson({ id: 'L9' }) }).leads).toEqual([]);
    expect(reducer(lost, { type: 'upsertLead', lead: leadJson({ id: 'L9' }) })).toBe(lost);
    expect(reducer(lost, { type: 'patchLead', id: 'L9', patch: {} })).toBe(lost);
    expect(reducer(lost, { type: 'removeLead', id: 'L9' })).toBe(lost);
    expect(reducer(lost, { type: 'upsertCampaign', campaign: { id: 'c1' } as Campaign })).toBe(lost);
    expect(reducer(lost, { type: 'setUi', patch: { q: 'x' } })).toBe(lost);
    expect(reducer(lost, { type: 'setPool', patch: { q: 'x' } })).toBe(lost);
    const none = reducer(ready, { type: 'noAccess', email: 'x@example.com', inactive: false });
    expect(reducer(none, { type: 'upsertLead', lead: leadJson({ id: 'L9' }) })).toBe(none);
  });
  it('sessionLost clears every lead and customer, keeps the email, and only applies once ready', () => {
    const withLead = reducer(ready, { type: 'upsertLead', lead: leadJson({ id: 'L1' }) });
    expect(reducer(withLead, { type: 'sessionLost', reason: 'expired' }))
      .toMatchObject({ phase: 'expired', email: 'a@example.com', leads: [], reps: [], customers: [], isAdmin: false });
    expect(reducer(withLead, { type: 'sessionLost', reason: 'inactive' }).phase).toBe('inactive');
    expect(reducer(initialState, { type: 'sessionLost', reason: 'expired' })).toBe(initialState);
  });
  it('setToday moves to the new Bangkok day and ignores the same day', () => {
    expect(reducer(ready, { type: 'setToday', today: '2026-11-04' })).toBe(ready);
    expect(reducer(ready, { type: 'setToday', today: '2026-11-05' }).today).toBe('2026-11-05');
  });
  it('upsertRep adds or updates a team member; commissionRate starts at 0', () => {
    const s = reducer(ready, { type: 'upsertRep', rep: { id: 'u2', name: 'พลอย', initials: 'พล', role: 'sales', active: true } });
    expect(s.reps.map((r) => r.id)).toEqual(['u1', 'u2']);
    expect(reducer(s, { type: 'upsertRep', rep: { id: 'u2', name: 'พลอย', initials: 'พล', role: 'sales', active: false } }).reps[1].active).toBe(false);
    expect(initialState.ui.commissionRate).toBe(0);
  });
  it('setPool merges the persistent pool filters', () => {
    expect(initialState.pool).toEqual({ brand: null, q: '', page: 0, grand: null, grandFor: null });
    expect(reducer(ready, { type: 'setPool', patch: { brand: 'hosttail', q: '081', page: 2 } }).pool)
      .toEqual({ brand: 'hosttail', q: '081', page: 2, grand: null, grandFor: null });
  });
  it('invalidatePool bumps poolVersion; live and focusSearch start false', () => {
    expect(initialState).toMatchObject({ live: false, poolVersion: 0, ui: { focusSearch: false } });
    expect(ready.live).toBe(true);
    expect(reducer(reducer(ready, { type: 'invalidatePool' }), { type: 'invalidatePool' }).poolVersion).toBe(2);
  });
});

describe('global brand', () => {
  it('defaults to bebeplay, setBrand works before and after loading, sessions keep it', () => {
    expect(initialState.brand).toBe('bebeplay');
    const s1 = reducer(initialState, { type: 'setBrand', brand: 'hosttail' });
    expect(s1.brand).toBe('hosttail'); // ก่อนโหลด (hydrate จาก localStorage) ต้องไม่ถูกทิ้ง
    const s2 = reducer(s1, { type: 'loaded', payload });
    expect(s2.brand).toBe('hosttail');
    expect(reducer(s2, { type: 'setBrand', brand: 'all' }).brand).toBe('all');
    expect(reducer(s2, { type: 'sessionLost', reason: 'expired' }).brand).toBe('hosttail');
    expect(reducer(s2, { type: 'noAccess', email: 'x@example.com', inactive: false }).brand).toBe('hosttail');
  });
  it('a sales rep cannot keep "all" after loading', () => {
    const s = reducer({ ...initialState, brand: 'all' }, { type: 'loaded', payload: { ...payload, isAdmin: false } });
    expect(s.brand).toBe('bebeplay');
    expect(reducer({ ...initialState, brand: 'all' }, { type: 'loaded', payload }).brand).toBe('all');
  });
});

describe('rfmConfig', () => {
  it('starts with the built-in rules and takes the loaded ones', () => {
    expect(initialState.rfmConfig.map((s) => s.key)).toContain('Hot');
    expect(ready.rfmConfig.map((s) => s.key)).not.toContain('Hot');
  });
});
