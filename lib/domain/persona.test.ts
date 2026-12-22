import { describe, expect, it } from 'vitest';
import { ageText, childText, hasPersonaInfo, petText, warrantyText } from './persona';
import type { PersonaJson } from '@/lib/api/types';

const base: PersonaJson = {
  brands: ['bebeplay'], gender: null, province: null, lineFollow: false, children: [], pets: [], warranties: [], refreshedAt: '2026-12-21T00:00:00Z',
};

describe('ageText', () => {
  it('formats months as Thai age', () => {
    expect(ageText(0)).toBe('ไม่ถึง 1 เดือน');
    expect(ageText(5)).toBe('5 เดือน');
    expect(ageText(12)).toBe('1 ปี');
    expect(ageText(26)).toBe('2 ปี 2 เดือน');
    expect(ageText(null)).toBe('ไม่ทราบอายุ');
  });
});

describe('childText', () => {
  it('shows gender and age', () => {
    expect(childText({ gender: 'male', due: false, months: 5, dueInDays: null })).toBe('ลูกชาย 5 เดือน');
    expect(childText({ gender: 'female', due: false, months: 30, dueInDays: null })).toBe('ลูกสาว 2 ปี 6 เดือน');
    expect(childText({ gender: null, due: false, months: 1, dueInDays: null })).toBe('ลูก 1 เดือน');
  });
  it('shows due date countdown', () => {
    expect(childText({ gender: null, due: true, months: null, dueInDays: 20 })).toBe('กำหนดคลอดอีก 20 วัน');
    expect(childText({ gender: null, due: true, months: null, dueInDays: 0 })).toBe('กำหนดคลอดวันนี้');
    expect(childText({ gender: null, due: true, months: null, dueInDays: -3 })).toBe('เลยกำหนดคลอด 3 วัน');
    expect(childText({ gender: null, due: true, months: null, dueInDays: null })).toBe('กำลังตั้งครรภ์');
  });
});

describe('petText', () => {
  it('shows species, breed, age and weight', () => {
    expect(petText({ species: 'cat', breed: 'เปอร์เซีย', months: 24, weightKg: 4.2 })).toBe('แมว · เปอร์เซีย · 2 ปี · 4.2 กก.');
    expect(petText({ species: 'dog', breed: null, months: null, weightKg: null })).toBe('สุนัข');
    expect(petText({ species: null, breed: null, months: 3, weightKg: null })).toBe('สัตว์เลี้ยง · 3 เดือน');
  });
});

describe('warrantyText', () => {
  it('shows days left or expired', () => {
    expect(warrantyText({ sku: 'A', product: 'คอก', purchasedOn: null, expiresOn: '2027-01-01', daysLeft: 10 })).toBe('เหลือ 10 วัน');
    expect(warrantyText({ sku: 'A', product: 'คอก', purchasedOn: null, expiresOn: '2027-01-01', daysLeft: 0 })).toBe('หมดวันนี้');
    expect(warrantyText({ sku: 'A', product: 'คอก', purchasedOn: null, expiresOn: '2026-01-01', daysLeft: -2 })).toBe('หมดแล้ว');
    expect(warrantyText({ sku: 'A', product: 'คอก', purchasedOn: null, expiresOn: null, daysLeft: null })).toBe('ไม่มีวันหมด');
  });
});

describe('hasPersonaInfo', () => {
  it('is false for a member with nothing useful', () => {
    expect(hasPersonaInfo(base)).toBe(false);
  });
  it('is true with children, pets, warranties, gender or province', () => {
    expect(hasPersonaInfo({ ...base, children: [{ gender: null, due: true, months: null, dueInDays: 5 }] })).toBe(true);
    expect(hasPersonaInfo({ ...base, province: 'กรุงเทพมหานคร' })).toBe(true);
  });
});
