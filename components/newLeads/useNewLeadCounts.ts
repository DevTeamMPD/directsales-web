'use client';

import { useEffect, useMemo, useState } from 'react';
import { getNewLeadCounts } from '@/lib/api/rpc';
import { demoNewLeads, mapNewLeadCounts, type NewLeadCounts } from '@/lib/domain/newLeads';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * จำนวนลูกค้าใหม่ ทั้งหมด / เร่งด่วน / หลุดกรอบ / Hot / ยังไม่ได้ตาม / นัดวันนี้ (dsales_new_leads_counts) ของ owner + แบรนด์
 * - owner null = ไม่โหลด (คืน null) · โหลดใหม่เมื่อ owner/แบรนด์เปลี่ยน หรือ version เพิ่ม (หลังบันทึก/ส่งข้อความ)
 * - ผลผูกกับ key ของ owner/แบรนด์ที่ขอ: ระหว่างรอผลของ owner/แบรนด์ใหม่ (หรือโหลดไม่ได้) คืน null
 *   (version เพิ่มอย่างเดียว = คงตัวเลขเดิมไว้จนผลใหม่มา)
 * - โหมด fixture: นับจาก state.newLeadsDemo แบบเดียวกับรายการ (demoNewLeads) วันนี้ = state.today
 */
export function useNewLeadCounts(owner: string | null, brand: string | null, version = 0): NewLeadCounts | null {
  const { live, meId, newLeadsDemo, today } = useAppState();
  const { handleAuthError } = useActions();
  const key = `${owner ?? ''}|${brand ?? ''}`;
  const [got, setGot] = useState<{ key: string; counts: NewLeadCounts } | null>(null);

  useEffect(() => {
    if (!live || owner === null) return;
    let alive = true;
    getNewLeadCounts(owner, brand).then(
      (c) => {
        if (alive) setGot({ key, counts: mapNewLeadCounts(c) });
      },
      (e: unknown) => {
        if (alive) handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, owner, brand, key, version, handleAuthError]);

  const demo = useMemo(
    () => (live || owner === null ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand, window: '', today, q: '', page: 0 }).counts),
    [live, owner, brand, meId, today, newLeadsDemo],
  );
  if (owner === null) return null;
  return live ? (got?.key === key ? got.counts : null) : demo;
}
