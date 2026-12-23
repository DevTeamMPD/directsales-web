import { describe, expect, it } from 'vitest';
import { ANSWER_MAX_CHARS, canSaveAnswer, customerQuote, QUOTE_MAX_CHARS, waitingText } from './aiQuestions';

describe('AI questions waiting for a rep', () => {
  it('canSaveAnswer needs non-empty text within the limit', () => {
    expect(canSaveAnswer('  ')).toBe(false);
    expect(canSaveAnswer(' 4.2 กก. ')).toBe(true);
    expect(canSaveAnswer('ก'.repeat(ANSWER_MAX_CHARS))).toBe(true);
    expect(canSaveAnswer('ก'.repeat(ANSWER_MAX_CHARS + 1))).toBe(false);
  });
  it('waitingText counts days in date strings', () => {
    expect(waitingText('2026-12-23', '2026-12-23')).toBe('รอคำตอบตั้งแต่วันนี้');
    expect(waitingText('2026-12-20', '2026-12-23')).toBe('รอคำตอบมา 3 วัน');
    expect(waitingText('2026-12-30', '2027-01-02')).toBe('รอคำตอบมา 3 วัน');
    expect(waitingText('2026-12-25', '2026-12-23')).toBe('รอคำตอบตั้งแต่วันนี้');
  });
  it('customerQuote keeps the last two customer messages, oldest first', () => {
    const chat = [
      { at: '2026-11-01 10:00', who: 'ลูกค้า', text: 'สวัสดีค่ะ' },
      { at: '2026-11-01 10:01', who: 'แอดมิน', text: 'สวัสดีค่ะ' },
      { at: '2026-11-02 09:00', who: 'ลูกค้า', text: 'ตัวเครื่อง\nหนักเท่าไรคะ' },
      { at: '2026-11-02 09:01', who: 'ลูกค้า', text: '  ' },
      { at: '2026-11-03 09:00', who: 'ลูกค้า', text: 'มีสีเทาไหม' },
    ];
    expect(customerQuote(chat)).toBe('2026-11-02 ตัวเครื่อง หนักเท่าไรคะ\n2026-11-03 มีสีเทาไหม');
    expect(customerQuote([])).toBe('');
    expect(customerQuote([{ at: '2026-11-03 09:00', who: 'ลูกค้า', text: 'ก'.repeat(900) }]).length).toBe(QUOTE_MAX_CHARS);
  });
});
