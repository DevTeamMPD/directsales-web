import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApplySql, decide, mergePosts, parseExport, postPrompt, segmentList, summarize, systemPrompt } from './lib.mjs';

const SEGS = [
  { id: 1, category: 'Baby Fence (คอกกั้นเด็ก)', model: null },
  { id: 3, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'HugBear' },
  { id: 8, category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', model: null },
];
const POST = {
  post_id: '1_2', ad_title: 'VDO คอก', rooms: 45,
  campaigns: [{ campaign: 'Message-fbads&bebeplay-fence-hugbear', adset: 'A26' }],
  chats: [['C: สนใจคอกกั้นเด็ก รุ่น Hug Bear', 'A: ได้ค่ะ']],
};

test('parseExport reads the saved MCP result and plain JSON', () => {
  const inner = `Below is…\n<untrusted-data-x>\n${JSON.stringify([{ posts: [POST] }])}\n</untrusted-data-x>\n\nUse this…`;
  assert.deepEqual(parseExport(JSON.stringify({ result: inner })).map((p) => p.post_id), ['1_2']);
  assert.deepEqual(parseExport(JSON.stringify([POST])).map((p) => p.post_id), ['1_2']);
  assert.throws(() => parseExport('nothing'), /ไม่พบข้อมูล/);
});

test('mergePosts drops duplicates and sorts', () => {
  assert.deepEqual(mergePosts([[{ post_id: 'b' }, { post_id: 'a' }], [{ post_id: 'a' }]]).map((p) => p.post_id), ['a', 'b']);
});

test('prompts carry the segment list, campaigns and chats', () => {
  assert.equal(segmentList(SEGS), '1: Baby Fence (คอกกั้นเด็ก)\n3: Baby Fence (คอกกั้นเด็ก) › HugBear\n8: Pet Mat (แผ่นรองสัตว์เลี้ยง)');
  assert.match(systemPrompt(SEGS), /3: Baby Fence \(คอกกั้นเด็ก\) › HugBear/);
  const p = postPrompt(POST);
  assert.match(p, /campaign: Message-fbads&bebeplay-fence-hugbear \| ad set: A26/);
  assert.match(p, /Room 1:\n {2}C: สนใจคอกกั้นเด็ก/);
  assert.match(postPrompt({ post_id: 'x', campaigns: [], chats: [] }), /\(none found\)[\s\S]*\(no text messages\)/);
});

test('decide: only known ids at or above the confidence bar', () => {
  const ids = new Set([1, 3, 8]);
  assert.deepEqual(decide({ segment_id: 3, confidence: 0.9 }, ids, 0.7), { apply: true, reason: 'ok' });
  assert.equal(decide({ segment_id: 3, confidence: 0.6 }, ids, 0.7).reason, 'low_confidence');
  assert.equal(decide({ segment_id: 99, confidence: 0.9 }, ids, 0.7).reason, 'unknown_id');
  assert.equal(decide({ segment_id: null, confidence: 0.9 }, ids, 0.7).reason, 'none');
});

test('apply SQL escapes quotes and never overwrites a set post', () => {
  const sql = buildApplySql([{ post_id: "1_2", segment_id: 3, note: "แคมเปญ 'hugbear'" }]);
  assert.match(sql, /\('1_2', 3, 'แคมเปญ ''hugbear'''\)/);
  assert.match(sql, /p\.segment_id is null/);
  assert.match(sql, /source = 'ai'/);
  assert.equal(buildApplySql([]), '-- ไม่มีโพสต์ที่จะตั้งค่า\n');
});

test('summarize counts posts and rooms per segment, skips and suggestions', () => {
  const s = summarize([
    { post_id: 'a', rooms: 40, segment_id: 3, confidence: 0.95 },
    { post_id: 'b', rooms: 10, segment_id: 3, confidence: 0.8 },
    { post_id: 'c', rooms: 5, segment_id: 8, confidence: 0.5, suggested_model: 'Little Paws' },
    { post_id: 'd', rooms: 2, segment_id: null, confidence: 0.2 },
    { post_id: 'e', rooms: 1, error: 'boom' },
  ], SEGS, 0.7);
  assert.equal(s.posts, 5);
  assert.equal(s.apply, 2);
  assert.equal(s.applyRooms, 50);
  assert.deepEqual(s.bySegment, [{ seg: 'Baby Fence (คอกกั้นเด็ก) › HugBear', posts: 2, rooms: 50 }]);
  assert.deepEqual(s.skipped, { none: 1, unknown_id: 0, low_confidence: 1, error: 1 });
  assert.deepEqual(s.suggestions, [{ name: 'Little Paws', posts: 1 }]);
});
