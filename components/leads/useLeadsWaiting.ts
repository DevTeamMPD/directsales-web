'use client';

import { useEffect, useState } from 'react';
import { getLeadsWaiting } from '@/lib/api/rpc';
import type { WaitingMap } from '@/lib/domain/leadsWaiting';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

const EMPTY: WaitingMap = {};

/** ลีดที่ลูกค้ารอคำตอบ (ล็อกอินจริงเท่านั้น) · โหลดเมื่อเข้าหน้า และทุกครั้งที่สลับแท็บ (reloadKey เปลี่ยน) */
export function useLeadsWaiting(reloadKey: string): WaitingMap {
  const { live } = useAppState();
  const { handleAuthError } = useActions();
  const { forUser } = useActor();
  const [map, setMap] = useState<WaitingMap>(EMPTY);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    getLeadsWaiting(forUser ?? null).then(
      (r) => { if (alive) setMap(r ?? EMPTY); },
      (e) => { if (alive) handleAuthError(e); },
    );
    return () => { alive = false; };
  }, [live, forUser, reloadKey, handleAuthError]);
  return map;
}
