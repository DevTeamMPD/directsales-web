import { describe, expect, it } from 'vitest';
import type { AdPostJson, ProductSegmentJson } from '@/lib/api/types';
import {
  adMatchText, categoryOptions, demoAdPosts, mapAdPost, mapSegment, postUrl, segmentLabel, segmentOptions, shortCategory,
} from './adPosts';

const seg = (o: Partial<ProductSegmentJson>): ProductSegmentJson => ({ id: 1, category: 'Baby Fence (คอกกั้นเด็ก)', model: null, sort_order: 10, active: true, posts: 0, ...o });
const post = (o: Partial<AdPostJson>): AdPostJson => ({
  post_id: '111_222', ad_title: 'VDO3', first_seen: '2026-11-01T03:00:00Z', last_seen: '2026-11-03T03:00:00Z', rooms: 5,
  segment_id: null, category: null, model: null, source: null, ai_note: null, updated_by_name: null, updated_at: null,
  ad_match: 'name', fb_ad_id: '9', adset_name: 'ชุด A', campaign_name: 'Message-fbads&bebeplay-fence-hugbear', total_count: 1, ...o,
});

describe('segment labels', () => {
  it('short category drops the Thai part in brackets', () => {
    expect(shortCategory('Baby Fence (คอกกั้นเด็ก)')).toBe('Baby Fence');
    expect(shortCategory('Playspace')).toBe('Playspace');
    expect(shortCategory('  ')).toBe('');
  });
  it('category › model, or the category alone', () => {
    expect(segmentLabel({ category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Homie' })).toBe('Baby Fence (คอกกั้นเด็ก) › Homie');
    expect(segmentLabel({ category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Homie' }, true)).toBe('Baby Fence › Homie');
    expect(segmentLabel({ category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', model: null }, true)).toBe('Pet Mat');
    expect(segmentLabel({ category: null, model: null })).toBe('');
  });
});

describe('ad match text', () => {
  it('campaign for name/spend, ระบุไม่ได้ for ambiguous, empty otherwise', () => {
    expect(adMatchText('name', 'C1')).toBe('C1');
    expect(adMatchText('spend', 'C2')).toBe('C2');
    expect(adMatchText('ambiguous', null)).toBe('ระบุไม่ได้');
    expect(adMatchText('none', null)).toBe('');
    expect(adMatchText(null, null)).toBe('');
  });
  it('post link', () => {
    expect(postUrl('111_222')).toBe('https://www.facebook.com/111_222');
    expect(postUrl('')).toBe('');
  });
});

describe('segments', () => {
  const list = [
    seg({ id: 1 }), seg({ id: 2, model: 'Homie', sort_order: 11 }), seg({ id: 3, category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', sort_order: 30 }),
    seg({ id: 4, category: 'Old (เก่า)', sort_order: 40, active: false }),
  ].map(mapSegment);
  it('maps ids to strings and posts to numbers', () => {
    expect(mapSegment(seg({ id: 7, posts: '3' }))).toEqual({ id: '7', category: 'Baby Fence (คอกกั้นเด็ก)', model: null, sortOrder: 10, active: true, posts: 3 });
  });
  it('category options = active categories, unique, in order', () => {
    expect(categoryOptions(list)).toEqual(['Baby Fence (คอกกั้นเด็ก)', 'Pet Mat (แผ่นรองสัตว์เลี้ยง)']);
  });
  it('select options = active segments + the current one even if inactive', () => {
    expect(segmentOptions(list, null).map((s) => s.id)).toEqual(['1', '2', '3']);
    expect(segmentOptions(list, '4').map((s) => s.id)).toEqual(['1', '2', '3', '4']);
  });
});

describe('ad posts', () => {
  it('maps a row (Bangkok times, numbers, campaign text)', () => {
    const p = mapAdPost(post({ segment_id: 2, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Homie', source: 'ai', rooms: '12' }));
    expect(p).toMatchObject({
      postId: '111_222', adTitle: 'VDO3', rooms: 12, segmentId: '2', source: 'ai', lastSeen: '2026-11-03T10:00', campaign: 'Message-fbads&bebeplay-fence-hugbear',
      adset: 'ชุด A', match: 'name',
    });
    expect(mapAdPost(post({ ad_match: 'ambiguous', campaign_name: null })).campaign).toBe('');
  });
  it('demo filter: status / category (case-insensitive) / search, unset first then rooms', () => {
    const rows = [
      post({ post_id: '1_1', ad_title: 'A', rooms: 3 }),
      post({ post_id: '1_2', ad_title: 'B คอก', rooms: 9, segment_id: 2, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Homie', source: 'manual' }),
      post({ post_id: '1_3', ad_title: 'C', rooms: 7 }),
    ];
    expect(demoAdPosts(rows, { status: '', category: '', q: '', page: 0 }).rows.map((p) => p.postId)).toEqual(['1_3', '1_1', '1_2']);
    expect(demoAdPosts(rows, { status: 'unset', category: '', q: '', page: 0 }).total).toBe(2);
    expect(demoAdPosts(rows, { status: 'set', category: '', q: '', page: 0 }).rows.map((p) => p.postId)).toEqual(['1_2']);
    expect(demoAdPosts(rows, { status: '', category: 'baby fence (คอกกั้นเด็ก)', q: '', page: 0 }).total).toBe(1);
    expect(demoAdPosts(rows, { status: '', category: '', q: 'คอก', page: 0 }).total).toBe(1);
    expect(demoAdPosts(rows, { status: '', category: '', q: '1_3', page: 0 }).total).toBe(1);
  });
});
