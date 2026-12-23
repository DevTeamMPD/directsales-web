'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAiQuestions } from '@/lib/api/rpc';
import type { AiQuestionJson } from '@/lib/domain/aiQuestions';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/** รายการ + จำนวนของแท็บ "รอเซลล์ตอบ" (ล็อกอินจริงเท่านั้น) · โหลดเมื่อเข้าหน้า / สลับแท็บ / หลังบันทึกคำตอบ */
export function useAiQuestions(active: boolean, status: 'open' | 'answered') {
  const { live } = useAppState();
  const { handleAuthError } = useActions();
  const { forUser } = useActor();
  const [open, setOpen] = useState(0);
  const [rows, setRows] = useState<AiQuestionJson[]>([]);
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    getAiQuestions(forUser ?? null, status).then(
      (r) => { if (alive) { setOpen(r.open); setRows(r.rows); setLoading(false); } },
      (e) => { if (alive) { setLoading(false); handleAuthError(e); } },
    );
    return () => { alive = false; };
  }, [live, forUser, status, version, active, handleAuthError]);
  return { open, rows, loading, reload };
}
