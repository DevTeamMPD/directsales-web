import { describe, expect, it } from 'vitest';
import { sentLines, type LastSent } from './lastSent';

const base: LastSent = { sentAt: '2026-12-20T03:00:00Z', sentDate: '2026-12-20', ai: true, template: null, offer: 'Bebekim Step 2 — ถึงรอบซื้อซ้ำ', promo: 'ส่วนลด15%', repliedDate: null };
const fmt = (d: string) => `<${d}>`;

describe('sentLines', () => {
  it('shows what the AI offered and how long the customer has been quiet', () => {
    expect(sentLines(base, '2026-12-23', fmt)).toEqual({ offer: 'เสนอ: Bebekim Step 2 — ถึงรอบซื้อซ้ำ · โปร: ส่วนลด15%', ai: true, reply: { text: 'ลูกค้ายังไม่ตอบ 3 วัน', tone: 'warn' } });
    expect(sentLines(base, '2026-12-21', fmt).reply).toEqual({ text: 'ลูกค้ายังไม่ตอบ 1 วัน', tone: 'muted' });
    expect(sentLines(base, '2026-12-20', fmt).reply.text).toBe('ส่งวันนี้ ลูกค้ายังไม่ตอบ');
  });
  it('a reply wins over the day count', () => {
    expect(sentLines({ ...base, repliedDate: '2026-12-21' }, '2026-12-30', fmt).reply).toEqual({ text: 'ลูกค้าตอบแล้ว · <2026-12-21>', tone: 'ok' });
  });
  it('falls back to the template name, then to a plain AI label, then to nothing', () => {
    expect(sentLines({ ...base, ai: false, offer: null, promo: null, template: 'Bebeplay ส่วนลด15%' }, '2026-12-23', fmt).offer).toBe('Template: Bebeplay ส่วนลด15%');
    expect(sentLines({ ...base, offer: null, promo: null }, '2026-12-23', fmt).offer).toBe('AI ร่างข้อความรายคน');
    expect(sentLines({ ...base, ai: false, offer: null, promo: null }, '2026-12-23', fmt).offer).toBeNull();
    expect(sentLines({ ...base, offer: null }, '2026-12-23', fmt).offer).toBe('โปร: ส่วนลด15%');
  });
});
