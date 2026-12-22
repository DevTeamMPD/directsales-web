import { describe, expect, it } from 'vitest';
import { ageText, buildDraftPrompt, DRAFT_SYSTEM_PROMPT, guardDraft, isDraftTone, openSlots, PROMO_SLOT, STYLE_MAX, usedText, type DraftContext } from './aiDraft';

const ctx = (over: Partial<DraftContext> = {}): DraftContext => ({
  id: 'L1', name: 'ขวัญใจ ศรีสุข', chatName: 'Kwanjai S.', brand: 'hosttail', status: 'callback', callback: '2026-11-03', interest: 'ทรายแมว',
  noCall: false, today: '2026-11-04', dsSince: '2026-10-20 10:00',
  rfm: { key: 'Loyal', orders: 4, dormantDays: 47, lastOrder: '2026-09-18', ltv: 2490, tone: 'ดูแล', behavior: 'ลูกค้าประจำ', action: 'เตือนรอบซื้อ', noOutreach: false },
  logs: [{ at: '2026-11-03 14:00', type: 'chat', result: 'ส่งโปรโมชันแล้ว', note: 'ขอดูโปรก่อน โทร 0812345678', due: '2026-11-03' }],
  buys: [{ date: '2026-09-18', product: 'ทรายแมว 10 ลิตร', amount: 790 }],
  chat: [{ at: '2026-10-12 20:11', who: 'ลูกค้า', text: 'มีกลิ่นลาเวนเดอร์ไหมคะ' }],
  cdp: { memberSince: '2026-03-02', points: 120, lineFollowed: true, birthMonth: 5, children: [], pets: [{ name: 'โมจิ', species: 'แมว', breed: 'สก็อตติชโฟลด์', birth: '2024-07-10', weightKg: 4.2 }] },
  ...over,
});

describe('AI draft message', () => {
  it('ageText counts whole months / years in Bangkok dates and handles due dates', () => {
    expect(ageText('2026-08-10', '2026-11-04')).toBe('2 เดือน');
    expect(ageText('2024-07-10', '2026-11-04')).toBe('2 ปี 3 เดือน');
    expect(ageText('2024-11-04', '2026-11-04')).toBe('2 ปี');
    expect(ageText('2027-01-01', '2026-11-04')).toBe('ยังไม่คลอด');
    expect(ageText(null, '2026-11-04')).toBe('');
  });
  it('buildDraftPrompt lists brand, tone, purchases, RFM guidance, member data, logs and chat — with long numbers masked', () => {
    const p = buildDraftPrompt(ctx(), 'friendly');
    expect(p).toContain('ร่างในนาม: แอดมินร้าน Hosttail · โทนข้อความ: เป็นกันเอง');
    expect(p).toContain('ลูกค้า: ขวัญใจ ศรีสุข (ชื่อในแชต Kwanjai S.) · สถานะการติดตาม callback · นัดติดต่อ 2026-11-03 · เซลล์บันทึกว่าสนใจ: ทรายแมว');
    expect(p).toContain('การซื้อ: 4 ครั้ง · ซื้อล่าสุด 2026-09-18 (47 วันก่อน) · กลุ่มลูกค้า Loyal');
    expect(p).toContain('แนวทางของกลุ่มลูกค้า: ลูกค้าประจำ → เตือนรอบซื้อ');
    expect(p).toContain('2026-09-18 ทรายแมว 10 ลิตร 790 บาท');
    expect(p).toContain('ข้อมูลสมาชิก: สมัครสมาชิก 2026-03-02 · ติดตาม LINE ร้านอยู่ · เกิดเดือน 5');
    expect(p).toContain('- สัตว์เลี้ยง: โมจิ · แมว · สก็อตติชโฟลด์ · อายุ 2 ปี 3 เดือน · 4.2 กก.');
    expect(p).toContain('หมายเหตุ: ขอดูโปรก่อน โทร [ตัวเลข]');
    expect(p).toContain('2026-10-12 20:11 ลูกค้า: มีกลิ่นลาเวนเดอร์ไหมคะ');
    expect(p).not.toContain('120'); // แต้มไม่ส่งให้ AI
    expect(p).not.toContain('2,490'); // ยอดซื้อรวมไม่ส่งให้ AI
  });
  it('buildDraftPrompt covers children, no member, no chat and a no-outreach group', () => {
    const p = buildDraftPrompt(ctx({
      brand: 'bebeplay', chat: [], logs: [], buys: [],
      cdp: { memberSince: null, points: 0, lineFollowed: false, birthMonth: null, pets: [], children: [
        { nickname: 'น้องภู', birth: '2026-08-10', due: false, gender: 'ชาย' }, { nickname: '', birth: '2027-02-01', due: true, gender: null }] },
    }), 'short');
    expect(p).toContain('- ลูก: น้องภู (ชาย) · อายุ 2 เดือน');
    expect(p).toContain('- ลูก: (ไม่ระบุชื่อ) · กำหนดคลอด 2027-02-01');
    expect(p).toMatch(/ประวัติซื้อ: ไม่มีรายการสินค้า[\s\S]*บันทึกของเซลล์: ไม่มี[\s\S]*แชต: ไม่มีห้องแชตที่ผูกไว้ หรือไม่มีข้อความ/);
    expect(p).toContain('โทนข้อความ: สั้นที่สุด');
    const q = buildDraftPrompt(ctx({ cdp: null, rfm: { ...ctx().rfm!, noOutreach: true } }), 'polite');
    expect(q).toContain('ข้อมูลสมาชิก: ไม่ได้สมัครสมาชิก');
    expect(q).toContain('แนวทางของกลุ่มลูกค้า: ไม่ควรส่งข้อความหากลุ่มนี้');
    expect(buildDraftPrompt(ctx({ rfm: null }), 'polite')).not.toContain('การซื้อ:');
  });
  it('buildDraftPrompt adds the rep style samples (masked, capped) only when there are some', () => {
    const p = buildDraftPrompt(ctx({ style: [' รับทราบค่าา เดี๋ยวแอดเช็กให้น้า ', 'โอนมาที่ 123-4-56789-0 ได้เลยค่า', '', ...Array.from({ length: 30 }, (_, i) => `ประโยคที่ ${i}`)] }), 'friendly');
    expect(p).toContain('ตัวอย่างสำนวนของเซลล์ (พิมพ์กับลูกค้ารายอื่น — ใช้เลียนวิธีพูดเท่านั้น):\n• รับทราบค่าา เดี๋ยวแอดเช็กให้น้า\n• โอนมาที่ [ตัวเลข] ได้เลยค่า');
    expect(p.match(/^• /gm)).toHaveLength(STYLE_MAX);
    expect(buildDraftPrompt(ctx(), 'friendly')).not.toContain('ตัวอย่างสำนวนของเซลล์');
    expect(buildDraftPrompt(ctx({ style: [] }), 'friendly')).not.toContain('ตัวอย่างสำนวนของเซลล์');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ตัวอย่างสำนวนของเซลล์');
  });
  it('guardDraft blocks no-outreach groups and empty drafts, and tidies the text', () => {
    const ok = guardDraft(ctx(), { should_send: true, summary: [' a ', '', 'b', 'c', 'd', 'e'], draft: '  สวัสดีค่ะ  \n\n\n\nสนใจไหมคะ ', reason: ' r ' });
    expect(ok).toEqual({ should_send: true, summary: ['a', 'b', 'c', 'd'], draft: 'สวัสดีค่ะ\n\nสนใจไหมคะ', reason: 'r' });
    expect(guardDraft(ctx(), { should_send: true, summary: [], draft: '  ', reason: '' })).toMatchObject({ should_send: false, draft: '', reason: 'AI ไม่แนะนำให้ส่งข้อความตอนนี้' });
    expect(guardDraft(ctx(), { should_send: false, summary: ['x'], draft: 'ทัก', reason: 'ลูกค้าแจ้งเคลม' })).toEqual({ should_send: false, summary: ['x'], draft: '', reason: 'ลูกค้าแจ้งเคลม' });
    const no = guardDraft({ rfm: { ...ctx().rfm!, noOutreach: true } }, { should_send: true, summary: [], draft: 'ทัก', reason: 'r' });
    expect(no.should_send).toBe(false);
    expect(no.reason).toContain('Loyal');
    expect(guardDraft(ctx(), { should_send: true, summary: [], draft: 'ก'.repeat(2000), reason: '' }).draft).toHaveLength(800);
  });
  it('openSlots finds unfilled [..] slots once each', () => {
    expect(openSlots(`ของเข้าแล้วค่ะ ${PROMO_SLOT} สนใจไหมคะ ${PROMO_SLOT} [ชื่อสินค้า]`)).toEqual([PROMO_SLOT, '[ชื่อสินค้า]']);
    expect(openSlots('ไม่มีช่อง')).toEqual([]);
  });
  it('usedText / isDraftTone / system prompt carry the promo slot rule', () => {
    expect(usedText({ chat: 12, buys: 3, logs: 0, cdp: true, rfm: 'Loyal', noOutreach: false, style: 14 })).toBe('AI อ่านจาก: แชต 12 ข้อความ · ประวัติซื้อ 3 รายการ · ข้อมูลสมาชิก · กลุ่ม Loyal · สำนวนเซลล์ 14 ประโยค');
    expect(usedText({ chat: 0, buys: 0, logs: 2, cdp: false, rfm: null, noOutreach: false, style: 0 })).toBe('AI อ่านจาก: ไม่มีแชต · ไม่มีประวัติซื้อ · บันทึก 2 รายการ');
    expect(isDraftTone('short')).toBe(true);
    expect(isDraftTone('rude')).toBe(false);
    expect(DRAFT_SYSTEM_PROMPT).toContain(PROMO_SLOT);
  });
});
