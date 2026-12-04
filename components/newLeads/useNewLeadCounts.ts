'use client';

import { useEffect, useMemo, useState } from 'react';
import { getNewLeadCounts } from '@/lib/api/rpc';
import { demoNewLeads, mapNewLeadCounts, type NewLeadCounts } from '@/lib/domain/newLeads';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * จำนวนลูกค้าใหม่ ทั้งหมด / เร่งด่วน / หลุดกรอบ (dsales_new_leads_counts) ของ owner + แบรนด์ — ใช้กับชิปในแผงและตัวเลขบนแท็บ
 * - owner null = ไม่โหลด (คืน null) · โหลด 1 ครั้งต่อ owner/แบรนด์ที่เปลี่ยน
 * - ผลผูกกับ key ของ owner/แบรนด์ที่ขอ: ระหว่างรอผลใหม่ (หรือโหลดไม่ได้) คืน null ไม่แสดงตัวเลขของ owner/แบรนด์เดิม
 * - โหมด fixture: นับจาก state.newLeadsDemo แบบเดียวกับรายการ (demoNewLeads)
 */
export function useNewLeadCounts(owner: string | null, brand: string | null): NewLeadCounts | null {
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
  }, [live, owner, brand, key, handleAuthError]);

  const demo = useMemo(
    () => (live || owner === null ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand, window: '', today, q: '', page: 0 }).counts),
    [live, owner, brand, meId, today, newLeadsDemo],
  );
  if (owner === null) return null;
  return live ? (got?.key === key ? got.counts : null) : demo;
}
