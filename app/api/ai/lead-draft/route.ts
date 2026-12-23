import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { customerQuote } from '@/lib/domain/aiQuestions';
import { buildDraftPrompt, DRAFT_SYSTEM_PROMPT, guardDraft, hasInsights, isDraftTone, threadDays, type DraftContext, type DraftInsights, type DraftResponse } from '@/lib/domain/aiDraft';
import { AI_MODEL } from '@/lib/domain/aiStatus';
import { ageMonths, briefCount, productBrief } from '@/lib/domain/productCatalog';
import { applyStockToBrief, stockLines, stockNote, stockOf, type StockRow, type StockSummary } from '@/lib/domain/stock';
import { CATALOG } from '@/lib/server/catalog';
import { stockIndexFor } from '@/lib/server/stockCache';
import { createClient } from '@/lib/supabase/server';

/**
 * POST /api/ai/lead-draft  { leadId: string, tone?: 'friendly' | 'human' }
 * เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด (ตรวจใน dsales_ai_draft_context พร้อมเพดานต่อวัน)
 * อ่านแชต/บันทึก/ประวัติซื้อ/กลุ่ม RFM/ข้อมูลสมาชิก CDP + ตัวอย่างสำนวนของเซลล์ (dsales_ai_draft_style) + ข้อมูลเชิงขาย (dsales_ai_draft_insights) + แคตตาล็อกสินค้า + สต็อก (dsales_ai_stock) → Claude Haiku 5.5 → สรุป + ร่างข้อความ 1 ข้อความ
 * ไม่ส่งข้อความและไม่เปลี่ยนลีด — บันทึกเฉพาะประวัติร่าง (dsales_ai_draft_save) เมื่อ AI ร่างให้
 * key อ่านจาก ANTHROPIC_API_KEY ฝั่ง server เท่านั้น
 */
export const runtime = 'nodejs';
export const maxDuration = 60;

const Result = z.object({
  should_send: z.boolean(),
  summary: z.array(z.string()),
  offer: z.string(),
  promo: z.string(),
  need: z.string(),
  draft: z.string(),
  reason: z.string(),
});

const json = (status: number, error: string) => Response.json({ error }, { status });
const STATUS: Readonly<Record<string, number>> = { forbidden: 403, not_found: 404, ai_draft_daily_limit: 429, not_member: 403 };

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, 'ai_not_configured');
  let body: { leadId?: unknown; tone?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, 'invalid_input');
  }
  if (typeof body.leadId !== 'string' || !body.leadId) return json(400, 'invalid_input');
  const tone = isDraftTone(body.tone) ? body.tone : 'friendly';

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return json(401, 'not_authenticated');
  const db = supabase.schema('dsales');

  const ctxRes = await db.rpc('dsales_ai_draft_context', { p_lead: body.leadId });
  if (ctxRes.error) return json(STATUS[ctxRes.error.message] ?? 400, ctxRes.error.message);
  const c = ctxRes.data as DraftContext;
  // สำนวนของเซลล์: ไม่มี/อ่านไม่ได้ = ร่างต่อโดยไม่มีตัวอย่าง (ไม่ใช่เหตุให้ร่างไม่ได้)
  const styleRes = await db.rpc('dsales_ai_draft_style', { p_lead: body.leadId });
  // ข้อมูลเชิงขาย (รอบซื้อ สินค้าที่เกี่ยวข้อง ประกัน ข้อความที่ส่งแล้ว template ที่เปิดใช้): อ่านไม่ได้ = ร่างต่อด้วยข้อมูลหลัก
  const insRes = await db.rpc('dsales_ai_draft_insights', { p_lead: body.leadId });
  c.insights = insRes.error || !insRes.data || typeof insRes.data !== 'object' ? null : (insRes.data as DraftInsights);
  // แคตตาล็อกสินค้าของแบรนด์: สินค้าที่ลูกค้ามี / เหมาะกับวัยลูกตอนนี้ / ที่ลูกค้าคล้ายกันซื้อ (คำอธิบาย + วัยที่เหมาะ)
  // ข้อความล่าสุดของลูกค้า + สิ่งที่เซลล์บันทึกว่าสนใจ: ใช้ค้นสินค้าที่ลูกค้าถามถึง เพื่อส่งรายละเอียดเต็มให้ AI ตอบคำถามค้าง
  const questions = [...c.chat.filter((m) => m.who === 'ลูกค้า').slice(-8).map((m) => m.text), c.interest ?? ''].filter(Boolean);
  c.products = productBrief(CATALOG, c.brand, {
    bought: [...c.buys.map((b) => b.product), ...(c.insights?.repeat ?? []).map((r) => r.product), ...(c.insights?.warranties ?? []).map((w) => w.product)],
    alsoBought: (c.insights?.alsoBought ?? []).map((a) => a.product),
    childMonths: (c.cdp?.children ?? []).filter((k) => !k.due).map((k) => ageMonths(k.birth, c.today)).filter((m): m is number => m != null),
    questions,
  });
  // สต็อก (dsales_ai_stock, cache 10 นาที): ตัดของที่หมดออกจากสิ่งที่ AI เสนอได้ + ดันของค้างสต็อก · อ่านไม่ได้ = ร่างต่อโดยไม่ใช้สต็อก
  const brandCatalog = CATALOG.filter((p) => p.brand === c.brand);
  const stockIdx = await stockIndexFor(c.brand, CATALOG, async () => {
    const r = await db.rpc('dsales_ai_stock', { p_brand: c.brand });
    const rows = (r.data as { rows?: unknown } | null)?.rows;
    return r.error || !Array.isArray(rows) ? null : (rows as StockRow[]);
  });
  let stockSummary: StockSummary | null = null;
  if (stockIdx) {
    if (c.insights) {
      const gone = c.insights.alsoBought.filter((a) => stockOf(a.product, stockIdx, brandCatalog)?.state === 'out').map((a) => a.product);
      c.insights.alsoBought = c.insights.alsoBought.filter((a) => !gone.includes(a.product));
      c.insights.repeat = c.insights.repeat.map((r) => {
        const st = stockOf(r.product, stockIdx, brandCatalog);
        return st?.state === 'out' ? { ...r, stock: 'ของหมดสต็อก — ห้ามชวนซื้อซ้ำตัวนี้' } : stockNote(st) ? { ...r, stock: stockNote(st) } : r;
      });
      c.products = productBrief(CATALOG, c.brand, {
        bought: [...c.buys.map((b) => b.product), ...c.insights.repeat.map((r) => r.product), ...c.insights.warranties.map((w) => w.product)],
        alsoBought: c.insights.alsoBought.map((a) => a.product),
        childMonths: (c.cdp?.children ?? []).filter((k) => !k.due).map((k) => ageMonths(k.birth, c.today)).filter((m): m is number => m != null),
    questions,
      });
      stockSummary = { removed: gone, low: [], push: [] };
    }
    const applied = applyStockToBrief(c.products, stockIdx, brandCatalog);
    c.products = applied.brief;
    stockSummary = {
      removed: Array.from(new Set([...(stockSummary?.removed ?? []), ...applied.summary.removed])), low: applied.summary.low, push: applied.summary.push,
    };
  }
  // โปรโมชั่นที่เปิดใช้ (แท็บ Template โปรโมชั่น): แหล่งเดียวของโปรที่ AI เสนอได้ + ต้นแบบสำนวน · อ่านไม่ได้ = ไม่มีโปร (เว้น [โปรปัจจุบัน])
  const promoRes = await db.rpc('dsales_ai_draft_promos', { p_lead: body.leadId });
  c.promos = Array.isArray(promoRes.data)
    ? (promoRes.data as Array<{ name?: unknown; body?: unknown }>).filter((p): p is { name: string; body: string } => typeof p.name === 'string' && typeof p.body === 'string')
    : [];
  if (c.insights && c.promos.length) {
    const names = new Set(c.promos.map((p) => p.name));
    c.insights.approved = c.insights.approved.filter((t) => !names.has(t.name));
  }
  // คำตอบที่เซลล์พิมพ์ไว้ในแท็บ "รอเซลล์ตอบ" (≤ 5 ใน 60 วัน): AI ใช้ตอบลูกค้าได้ · อ่านไม่ได้ = ร่างต่อโดยไม่มีคำตอบ
  const ansRes = await db.rpc('dsales_ai_draft_answers', { p_lead: body.leadId });
  c.answers = Array.isArray(ansRes.data)
    ? (ansRes.data as Array<{ question?: unknown; answer?: unknown; at?: unknown }>)
      .filter((x): x is { question: string; answer: string; at: string } => typeof x.question === 'string' && typeof x.answer === 'string')
      .map((x) => ({ question: x.question, answer: x.answer, at: typeof x.at === 'string' ? x.at : '' }))
    : [];
  c.style = Array.isArray(styleRes.data) ? (styleRes.data as unknown[]).filter((x): x is string => typeof x === 'string') : [];

  try {
    const res = await new Anthropic().messages.parse({
      model: AI_MODEL,
      max_tokens: 4000,
      system: DRAFT_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildDraftPrompt(c, tone) }],
      output_config: { effort: 'low', format: zodOutputFormat(Result) },
    });
    const r = res.parsed_output;
    if (res.stop_reason === 'refusal' || !r) return json(502, 'ai_error');
    const result = guardDraft(c, r);
    if (result.should_send) {
      const saved = await db.rpc('dsales_ai_draft_save', {
        p_lead: c.id, p_result: { ...result, tone },
        p_usage: { model: AI_MODEL, input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens },
      });
      if (saved.error) return json(STATUS[saved.error.message] ?? 400, saved.error.message);
    }
    // AI ตอบคำถามของลูกค้าจากข้อมูลไม่ได้ → ส่งเข้าแท็บ "รอเซลล์ตอบ" (บันทึกไม่ได้ = ยังคืนร่างตามปกติ)
    if (result.need) await db.rpc('dsales_ai_question_put', { p_lead: c.id, p_question: result.need, p_quote: customerQuote(c.chat) || null });
    const out: DraftResponse = {
      result, tone, threadDays: threadDays(c.chat, c.today), replyHour: c.insights?.replyHour ?? null, stock: stockLines(stockSummary),
      used: { chat: c.chat.length, buys: c.buys.length, logs: c.logs.length, cdp: !!c.cdp, rfm: c.rfm?.key ?? null, noOutreach: !!c.rfm?.noOutreach, style: c.style.length, insights: hasInsights(c.insights), catalog: briefCount(c.products), promos: c.promos.length },
    };
    return Response.json(out, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return json(502, e instanceof Anthropic.APIError ? `api_${e.status ?? 'error'}` : 'ai_error');
  }
}
