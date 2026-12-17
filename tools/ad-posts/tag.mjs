#!/usr/bin/env node
// AI ระบุหมวด › รุ่นของโพสต์โฆษณาครั้งเดียว (Task 6 แผน 2) — ไม่เขียน DB เอง: เขียนผลเป็นไฟล์ให้ผู้ใช้ตรวจก่อน
//
//   node tools/ad-posts/tag.mjs                  # ทุกโพสต์ใน data/input.json
//   node tools/ad-posts/tag.mjs --limit 10       # ลองก่อน 10 โพสต์
//   node tools/ad-posts/tag.mjs --min 0.8        # เกณฑ์ความมั่นใจที่จะเขียน (ค่าเริ่ม 0.7)
//
// เข้า: data/input.json (export.sql), data/segments.json ([{id, category, model}] ที่ active)
// ออก: data/results.json (ทุกโพสต์), data/apply.sql (SQL ครั้งเดียว — รันหลังผู้ใช้ตกลง), data/summary.json
// key: ANTHROPIC_API_KEY ใน .env.local / env หรือ `ant auth login` (ห้าม commit key)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { buildApplySql, decide, postPrompt, summarize, systemPrompt } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, 'data');
const MODEL = 'claude-opus-5-5';
const CONCURRENCY = 5;

const { values: args } = parseArgs({ options: { limit: { type: 'string' }, min: { type: 'string', default: '0.7' } } });
const MIN = Number(args.min);

// .env.local ของโปรเจกต์ (เฉพาะ ANTHROPIC_API_KEY — ไม่โหลดตัวแปรอื่น)
const envFile = join(here, '..', '..', '.env.local');
if (!process.env.ANTHROPIC_API_KEY && existsSync(envFile)) {
  const m = /^ANTHROPIC_API_KEY=(.+)$/m.exec(readFileSync(envFile, 'utf8'));
  if (m && m[1].trim()) process.env.ANTHROPIC_API_KEY = m[1].trim();
}

const posts = JSON.parse(readFileSync(join(DATA, 'input.json'), 'utf8')).slice(0, args.limit ? Number(args.limit) : undefined);
const segments = JSON.parse(readFileSync(join(DATA, 'segments.json'), 'utf8'));
const ids = new Set(segments.map((s) => s.id));

const Result = z.object({
  segment_id: z.number().int().nullable(),
  confidence: z.number(),
  note: z.string(),
  suggested_category: z.string().nullable(),
  suggested_model: z.string().nullable(),
});

const client = new Anthropic();
const system = systemPrompt(segments);
const results = new Array(posts.length);
const usage = { input: 0, output: 0, cacheRead: 0 };
let next = 0, done = 0;

async function tag(p) {
  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // ถ้า Opus 5.5 ปฏิเสธ ให้ API ส่งต่อรุ่นสำรองในคำขอเดียวกัน
      cache_control: { type: 'ephemeral' },
      system,
      messages: [{ role: 'user', content: postPrompt(p) }],
      output_config: { effort: 'low', format: betaZodOutputFormat(Result) },
    });
    usage.input += res.usage.input_tokens;
    usage.output += res.usage.output_tokens;
    usage.cacheRead += res.usage.cache_read_input_tokens ?? 0;
    if (res.stop_reason === 'refusal' || !res.parsed_output) return { post_id: p.post_id, ad_title: p.ad_title, rooms: p.rooms, error: res.stop_reason ?? 'no_output' };
    return { post_id: p.post_id, ad_title: p.ad_title, rooms: p.rooms, ...res.parsed_output };
  } catch (e) {
    const error = e instanceof Anthropic.AuthenticationError || /resolve authentication/i.test(String(e?.message)) ? 'auth'
      : e instanceof Anthropic.RateLimitError ? 'rate_limit'
      : e instanceof Anthropic.APIError ? `api_${e.status ?? 'error'}` : String(e?.message ?? e);
    if (error === 'auth') {
      console.error('ไม่มี/ใช้ไม่ได้: ANTHROPIC_API_KEY (ใส่ใน .env.local หรือ `ant auth login`)');
      process.exit(1);
    }
    return { post_id: p.post_id, ad_title: p.ad_title, rooms: p.rooms, error };
  }
}

async function worker() {
  while (next < posts.length) {
    const i = next++;
    results[i] = await tag(posts[i]);
    done++;
    if (done % 25 === 0 || done === posts.length) console.log(`${done}/${posts.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const apply = results.filter((r) => !r.error && decide(r, ids, MIN).apply);
const summary = { model: MODEL, min: MIN, usage, ...summarize(results, segments, MIN) };
writeFileSync(join(DATA, 'results.json'), JSON.stringify(results, null, 2));
writeFileSync(join(DATA, 'apply.sql'), buildApplySql(apply));
writeFileSync(join(DATA, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
