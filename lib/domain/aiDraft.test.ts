import { describe, expect, it } from 'vitest';
import { ageText, buildDraftPrompt, DRAFT_SYSTEM_PROMPT, guardDraft, isDraftTone, hasInsights, openSlots, threadDays, threadStage, threadText, THREAD_FRESH_DAYS, PROMO_SLOT, replyWindowText, STYLE_MAX, usedText, type DraftInsights, type DraftContext } from './aiDraft';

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
    expect(p).toContain('ร่างในนาม: แอดมินร้าน Hosttail · โทนข้อความ: น่ารัก สดใส เป็นกันเอง');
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
    }), 'human');
    expect(p).toContain('- ลูก: น้องภู (ชาย) · อายุ 2 เดือน');
    expect(p).toContain('- ลูก: (ไม่ระบุชื่อ) · กำหนดคลอด 2027-02-01');
    expect(p).toMatch(/ประวัติซื้อ: ไม่มีรายการสินค้า[\s\S]*บันทึกของเซลล์: ไม่มี[\s\S]*แชต: ไม่มีห้องแชตที่ผูกไว้ หรือไม่มีข้อความ/);
    expect(p).toContain('โทนข้อความ: ภาษาคน');
    const q = buildDraftPrompt(ctx({ cdp: null, rfm: { ...ctx().rfm!, noOutreach: true } }), 'human');
    expect(q).toContain('ข้อมูลสมาชิก: ไม่ได้สมัครสมาชิก');
    expect(q).toContain('แนวทางของกลุ่มลูกค้า: ไม่ควรส่งข้อความหากลุ่มนี้');
    expect(buildDraftPrompt(ctx({ rfm: null }), 'human')).not.toContain('การซื้อ:');
  });
  it('buildDraftPrompt adds the rep style samples (masked, capped) only when there are some', () => {
    const p = buildDraftPrompt(ctx({ style: [' รับทราบค่าา เดี๋ยวแอดเช็กให้น้า ', 'โอนมาที่ 123-4-56789-0 ได้เลยค่า', '', ...Array.from({ length: 30 }, (_, i) => `ประโยคที่ ${i}`)] }), 'friendly');
    expect(p).toContain('ตัวอย่างสำนวนของเซลล์ (พิมพ์กับลูกค้ารายอื่น — ใช้เลียนวิธีพูดเท่านั้น):\n• รับทราบค่าา เดี๋ยวแอดเช็กให้น้า\n• โอนมาที่ [ตัวเลข] ได้เลยค่า');
    expect(p.match(/^• /gm)).toHaveLength(STYLE_MAX);
    expect(buildDraftPrompt(ctx(), 'friendly')).not.toContain('ตัวอย่างสำนวนของเซลล์');
    expect(buildDraftPrompt(ctx({ style: [] }), 'friendly')).not.toContain('ตัวอย่างสำนวนของเซลล์');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ตัวอย่างสำนวนของเซลล์');
  });
  it('buildDraftPrompt adds sales insights: cycle, repeat items, warranties, co-purchases, sent messages and approved templates', () => {
    const insights: DraftInsights = {
      cycleDays: 40, daysSinceLast: 47, gender: 'female', replyHour: 20,
      repeat: [{ product: 'ทรายแมว 10 ลิตร', times: 4, last: '2026-09-18' }, { product: 'ที่ลับเล็บ', times: 2, last: '2026-08-01', stock: 'ของหมดสต็อก — ห้ามชวนซื้อซ้ำตัวนี้' }],
      alsoBought: [{ product: 'ที่ตักทราย', buyers: 12 }, { product: 'ห้องน้ำแมวทรงโดม', buyers: 7 }],
      warranties: [{ product: 'คอนโดแมว รุ่น Mori', purchasedOn: '2026-01-05', expiresOn: '2027-01-05' }],
      sent: [{ at: '2026-10-28 10:00', text: 'สวัสดีค่ะ โทร 0812345678' }],
      approved: [{ name: 'ซื้อซ้ำ Hosttail', body: 'สวัสดีค่ะคุณ {ชื่อ} ทรายแมวลด 10% ถึงสิ้นเดือน' }],
    };
    const p = buildDraftPrompt(ctx({ insights }), 'friendly');
    expect(p).toContain('รอบซื้อ: ซื้อห่างกันประมาณทุก 40 วัน · ซื้อล่าสุด 47 วันก่อน (ถึงรอบแล้ว)');
    expect(p).toContain('สินค้าที่ซื้อซ้ำ: ทรายแมว 10 ลิตร (4 ครั้ง ล่าสุด 2026-09-18) · ที่ลับเล็บ (2 ครั้ง ล่าสุด 2026-08-01) [ของหมดสต็อก — ห้ามชวนซื้อซ้ำตัวนี้]');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ห้ามเขียนเรื่องจำนวนสต็อก');
    expect(p).toContain('สินค้าที่ลงทะเบียนประกันไว้: คอนโดแมว รุ่น Mori (ซื้อ 2026-01-05)');
    expect(p).toContain('ลูกค้าที่ซื้อคล้ายกันมักซื้อด้วย: ที่ตักทราย · ห้องน้ำแมวทรงโดม');
    expect(p).toContain('ข้อความที่ระบบส่งไปแล้ว (ใหม่→เก่า):\n- 2026-10-28 10:00 สวัสดีค่ะ โทร [ตัวเลข]');
    expect(p).toContain('- ซื้อซ้ำ Hosttail: สวัสดีค่ะคุณ {ชื่อ} ทรายแมวลด 10% ถึงสิ้นเดือน');
    expect(p).toMatch(/มักซื้อด้วย: ที่ตักทราย · ห้องน้ำแมวทรงโดม\n/); // จำนวนผู้ซื้อไม่ส่งให้ AI
    expect(buildDraftPrompt(ctx({ insights: { ...insights, daysSinceLast: 10 } }), 'friendly')).toContain('(ยังไม่ถึงรอบ)');
    const none = buildDraftPrompt(ctx({ insights: { cycleDays: null, daysSinceLast: 5, gender: null, replyHour: null, repeat: [], alsoBought: [], warranties: [], sent: [], approved: [] } }), 'friendly');
    expect(none).not.toMatch(/รอบซื้อ:|สินค้าที่ซื้อซ้ำ|ประกันไว้|มักซื้อด้วย|ส่งไปแล้ว|หัวหน้าอนุมัติ/);
    expect(hasInsights(insights)).toBe(true);
    expect(hasInsights({ ...insights, cycleDays: null, repeat: [], alsoBought: [], warranties: [] })).toBe(false);
    expect(hasInsights(null)).toBe(false);
  });
  it('buildDraftPrompt adds the brand catalog block only when it has products', () => {
    const p = buildDraftPrompt(ctx({ products: {
      owned: [{ name: 'bebeplay หมอนหัวทุย', age: 'แรกเกิด - 12 เดือน', desc: 'หายใจผ่านได้', note: 'ลูกโตเกินช่วงวัยของสินค้านี้แล้ว' }],
      forAge: [{ name: 'bebeplay เก้าอี้ทานข้าว', age: '6 เดือน - 3 ปี', desc: 'ปรับได้ 3 ระดับ' }], related: [],
    } }), 'friendly');
    expect(p).toContain('แคตตาล็อกสินค้า (ข้อมูลจริงของแบรนด์):\nสินค้าที่ลูกค้ามี:\n- bebeplay หมอนหัวทุย · วัยที่เหมาะ: แรกเกิด - 12 เดือน · ลูกโตเกินช่วงวัยของสินค้านี้แล้ว · หายใจผ่านได้');
    expect(p).toContain('เหมาะกับวัยของลูกตอนนี้ (ลูกค้ายังไม่มี):\n- bebeplay เก้าอี้ทานข้าว · วัยที่เหมาะ: 6 เดือน - 3 ปี · ปรับได้ 3 ระดับ');
    expect(p).not.toContain('รายละเอียดของสินค้าที่ลูกค้าคล้ายกันซื้อ');
    expect(buildDraftPrompt(ctx({ products: { owned: [], forAge: [], related: [] } }), 'friendly')).not.toContain('แคตตาล็อกสินค้า (');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ห้ามเสนอสินค้าที่ไม่เหมาะกับวัยของลูกตอนนี้');
    const q = buildDraftPrompt(ctx({ products: { owned: [], forAge: [], related: [], answers: [{ name: 'bebeplay ชั้นเปลี่ยนผ้าอ้อม พร้อมเครื่องชั่งน้ำหนัก', age: 'แรกเกิดขึ้นไป', desc: '• รองรับน้ำหนักได้ 50 กิโลกรัม\n• ขนาดสินค้า : 76.5 x 54 x 94 cm' }] } }), 'human');
    expect(q).toContain('ข้อมูลสินค้าสำหรับตอบคำถาม (รายละเอียดเต็มจากแบรนด์ — ใช้ตอบคำถามของลูกค้าได้ตามตัวอักษร):\n【bebeplay ชั้นเปลี่ยนผ้าอ้อม พร้อมเครื่องชั่งน้ำหนัก】 วัยที่เหมาะ: แรกเกิดขึ้นไป\n• รองรับน้ำหนักได้ 50 กิโลกรัม\n• ขนาดสินค้า : 76.5 x 54 x 94 cm');
    expect(q).not.toContain('แคตตาล็อกสินค้า (');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ตอบในข้อความเลย');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ห้ามเอาตัวเลขของเรื่องอื่นมาตอบแทน');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ให้ข้อมูลที่เกี่ยวข้องซึ่งมีอยู่ทันที');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ห้ามเขียนว่า "กำลังสอบถามทีม"');
  });
  it('thread age: days since the customer last wrote, its stage, the prompt line and the popup line', () => {
    const chat = [{ at: '2026-09-01 10:00', who: 'ลูกค้า' }, { at: '2026-10-12 20:11', who: 'ลูกค้า' }, { at: '2026-11-01 09:00', who: 'แอดมิน' }];
    expect(threadDays(chat, '2026-11-04')).toBe(23);
    expect(threadDays(chat, '2026-10-12')).toBe(0);
    expect(threadDays([{ at: '2026-11-01 09:00', who: 'แอดมิน' }], '2026-11-04')).toBeNull();
    expect(threadDays([{ at: '2026-12-30 23:50', who: 'ลูกค้า' }], '2027-01-02')).toBe(3);
    expect([0, THREAD_FRESH_DAYS, THREAD_FRESH_DAYS + 1, 45, 46, 60].map(threadStage)).toEqual(['fresh', 'fresh', 'late', 'late', 'late', 'late']);
    expect(threadStage(null)).toBeNull();
    expect(buildDraftPrompt(ctx(), 'friendly')).toContain('ลูกค้าพิมพ์ล่าสุด: 23 วันก่อน (ช่วงค้างนาน)\nแชต เก่า→ใหม่:');
    expect(buildDraftPrompt(ctx({ today: '2026-12-11' }), 'friendly')).toContain('ลูกค้าพิมพ์ล่าสุด: 60 วันก่อน (ช่วงค้างนาน)');
    expect(buildDraftPrompt(ctx({ today: '2026-10-14' }), 'friendly')).toContain('ลูกค้าพิมพ์ล่าสุด: 2 วันก่อน (ช่วงใหม่)');
    expect(buildDraftPrompt(ctx({ chat: [] }), 'friendly')).not.toContain('ลูกค้าพิมพ์ล่าสุด');
    expect(threadText(5)).toBe('');
    expect(threadText(null)).toBe('');
    expect(threadText(23)).toContain('ลูกค้าพิมพ์ล่าสุด 23 วันก่อน');
    expect(threadText(60)).toContain('ไม่แนบโปร');
    const withAns = buildDraftPrompt(ctx({ answers: [{ question: 'น้ำหนักตัวเครื่องเท่าไร', answer: '4.2 กก.', at: '2026-11-01' }] }), 'human');
    expect(withAns).toContain('- ถาม: น้ำหนักตัวเครื่องเท่าไร → ตอบ: 4.2 กก.');
    expect(buildDraftPrompt(ctx(), 'human')).not.toContain('คำตอบจากเซลล์ (');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ช่วงค้างนาน (เกิน 14 วัน)');
    expect(DRAFT_SYSTEM_PROMPT).not.toContain('ห้ามแตะเรื่องเดิม');
  });
  it('buildDraftPrompt lists the active promotions, and the system prompt makes them the only promo source', () => {
    const p = buildDraftPrompt(ctx({ promos: [{ name: 'Hosttail ส่วนลด15%', body: '🐾 คิดถึงนะคะ\n🎁 รับส่วนลดทันที 15% เมื่อช้อปครบ 1,000 บาท' }] }), 'friendly');
    expect(p).toContain('โปรโมชั่นที่ใช้ได้ตอนนี้ (จากแท็บ Template โปรโมชั่น — เสนอ 1 โปร และเลียนสำนวนของข้อความนี้):\n【Hosttail ส่วนลด15%】\n🐾 คิดถึงนะคะ\n🎁 รับส่วนลดทันที 15% เมื่อช้อปครบ 1,000 บาท');
    expect(buildDraftPrompt(ctx({ promos: [] }), 'friendly')).not.toContain('โปรโมชั่นที่ใช้ได้ตอนนี้');
    expect(buildDraftPrompt(ctx(), 'friendly')).not.toContain('โปรโมชั่นที่ใช้ได้ตอนนี้');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ทุกข้อความต้องเสนอโปร 1 โปร');
    expect(DRAFT_SYSTEM_PROMPT).toContain('ห้ามเพิ่ม ลด หรือเปลี่ยนตัวเลข');
    expect(DRAFT_SYSTEM_PROMPT).toContain('เขียนให้เหมือนข้อความโปรต้นแบบ');
  });
  it('replyWindowText gives a two-hour window and wraps past midnight', () => {
    expect(replyWindowText(20)).toBe('ลูกค้ามักตอบแชตช่วง 20:00–22:00');
    expect(replyWindowText(23)).toBe('ลูกค้ามักตอบแชตช่วง 23:00–01:00');
    expect(replyWindowText(0)).toBe('ลูกค้ามักตอบแชตช่วง 00:00–02:00');
    expect(replyWindowText(null)).toBe('');
    expect(replyWindowText(24)).toBe('');
  });
  it('guardDraft blocks no-outreach groups and empty drafts, and tidies the text', () => {
    const ok = guardDraft(ctx(), { should_send: true, summary: [' a ', '', 'b', 'c', 'd', 'e'], offer: '  ทรายแมว \n ถึงรอบ ', promo: ' ส่วนลด15% ', need: ' เช็กสี ', draft: '  สวัสดีค่ะ  \n\n\n\nสนใจไหมคะ ', reason: ' r ' });
    expect(ok).toEqual({ should_send: true, summary: ['a', 'b', 'c', 'd'], offer: 'ทรายแมว ถึงรอบ', promo: 'ส่วนลด15%', need: 'เช็กสี', draft: 'สวัสดีค่ะ\n\nสนใจไหมคะ', reason: 'r' });
    expect(guardDraft(ctx(), { should_send: true, summary: [], offer: 'x', promo: 'p', need: '', draft: '  ', reason: '' })).toMatchObject({ should_send: false, offer: '', promo: '', draft: '', reason: 'AI ไม่แนะนำให้ส่งข้อความตอนนี้' });
    expect(guardDraft(ctx(), { should_send: false, summary: ['x'], offer: 'x', promo: 'p', need: 'n', draft: 'ทัก', reason: 'ลูกค้าแจ้งเคลม' })).toEqual({ should_send: false, summary: ['x'], offer: '', promo: '', need: 'n', draft: '', reason: 'ลูกค้าแจ้งเคลม' });
    const no = guardDraft({ rfm: { ...ctx().rfm!, noOutreach: true } }, { should_send: true, summary: [], offer: 'x', promo: '', need: '', draft: 'ทัก', reason: 'r' });
    expect(no.should_send).toBe(false);
    expect(no.reason).toContain('Loyal');
    expect(guardDraft(ctx(), { should_send: true, summary: [], offer: '', promo: '', need: '', draft: 'ก'.repeat(2000), reason: '' }).draft).toHaveLength(800);
  });
  it('openSlots finds unfilled [..] slots once each', () => {
    expect(openSlots(`ของเข้าแล้วค่ะ ${PROMO_SLOT} สนใจไหมคะ ${PROMO_SLOT} [ชื่อสินค้า]`)).toEqual([PROMO_SLOT, '[ชื่อสินค้า]']);
    expect(openSlots('ไม่มีช่อง')).toEqual([]);
  });
  it('usedText / isDraftTone / system prompt carry the promo slot rule', () => {
    expect(usedText({ chat: 12, buys: 3, logs: 0, cdp: true, rfm: 'Loyal', noOutreach: false, style: 14, insights: true, catalog: 3, promos: 1 })).toBe('AI อ่านจาก: แชต 12 ข้อความ · ประวัติซื้อ 3 รายการ · ข้อมูลสมาชิก · กลุ่ม Loyal · รอบซื้อ/สินค้าที่เกี่ยวข้อง · แคตตาล็อกสินค้า 3 รายการ · โปรโมชั่น 1 รายการ · สำนวนเซลล์ 14 ประโยค');
    expect(usedText({ chat: 0, buys: 0, logs: 2, cdp: false, rfm: null, noOutreach: false, style: 0, insights: false, catalog: 0, promos: 0 })).toBe('AI อ่านจาก: ไม่มีแชต · ไม่มีประวัติซื้อ · บันทึก 2 รายการ');
    expect(isDraftTone('human')).toBe(true);
    expect(isDraftTone('short')).toBe(false);
    expect(isDraftTone('rude')).toBe(false);
    expect(DRAFT_SYSTEM_PROMPT).toContain(PROMO_SLOT);
    expect(DRAFT_SYSTEM_PROMPT).toContain('น้ำเสียงน่ารักแบบข้อความของร้าน');
    expect(DRAFT_SYSTEM_PROMPT).not.toContain('ไม่ใช้อีโมจิ ');
    expect(buildDraftPrompt(ctx(), 'friendly')).toContain('ใช้อีโมจิ 3–5 ตัว');
    expect(buildDraftPrompt(ctx(), 'human')).toContain('ใช้อีโมจิ 0–1 ตัว');
  });
});
