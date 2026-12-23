'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getLeadsLastSent } from '@/lib/api/rpc';
import type { Lead } from '@/lib/api/types';
import { WORKER_SENT_RESULT } from '@/lib/domain/leads';
import type { LastSent } from '@/lib/domain/lastSent';
import { useActions, useAppState } from '@/lib/state/AppProvider';

const CHUNK = 100;

/**
 * ข้อความล่าสุดที่ระบบส่งจริงของลีด (dsales_leads_last_sent): สิ่งที่ AI เสนอ + ลูกค้าตอบหรือยัง
 * ขอเฉพาะลีดที่บันทึกล่าสุดเป็นข้อความที่ worker ส่ง และผู้ใช้มีสิทธิ์ (ของฉัน · หัวหน้า: ทุกลีดที่มีเจ้าของ)
 * key = ลีด + บันทึกล่าสุด → ส่งใหม่แล้วขอใหม่เอง · โหลดไม่สำเร็จ = เงียบ (ช่องแสดงแบบย่อเดิม) · โหมด fixture ไม่โหลด
 */
export function useLeadSent(leads: ReadonlyArray<Pick<Lead, 'id' | 'owner' | 'interactions'>>): ReadonlyMap<string, LastSent> {
  const { live, meId, isAdmin } = useAppState();
  const { handleAuthError } = useActions();
  const [map, setMap] = useState<ReadonlyMap<string, LastSent>>(() => new Map());
  const asked = useRef(new Set<string>());
  const want = useMemo(() => leads.flatMap((l) => {
    const last = l.interactions[l.interactions.length - 1];
    return last && last.result === WORKER_SENT_RESULT && l.owner && (isAdmin || l.owner === meId) ? [{ id: l.id, key: `${l.id}:${last.id}` }] : [];
  }), [leads, isAdmin, meId]);

  useEffect(() => {
    if (!live) return;
    const missing = want.filter((w) => !asked.current.has(w.key));
    if (!missing.length) return;
    for (const w of missing) asked.current.add(w.key);
    for (let i = 0; i < missing.length; i += CHUNK) {
      const part = missing.slice(i, i + CHUNK);
      getLeadsLastSent(part.map((w) => w.id)).then(
        (res) => setMap((prev) => {
          const next = new Map(prev);
          for (const [id, v] of Object.entries(res || {})) next.set(id, v);
          return next;
        }),
        (e: unknown) => {
          for (const w of part) asked.current.delete(w.key);
          handleAuthError(e);
        },
      );
    }
  }, [live, want, handleAuthError]);

  return map;
}
