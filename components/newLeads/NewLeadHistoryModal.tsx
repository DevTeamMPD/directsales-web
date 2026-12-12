'use client';

import { useEffect, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { errorMessage } from '@/lib/api/errors';
import { getNewLeadHistory } from '@/lib/api/rpc';
import type { NewLeadLogJson } from '@/lib/api/types';
import { PATHS } from '@/lib/constants';
import { demoNewLeadHistory, mapNlLog } from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { fmtDate, fmtDT } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * popup ประวัติของห้องลูกค้าใหม่ (dsales_new_lead_history ใหม่สุดก่อน) รวมแถวที่ worker ส่ง ("ส่งข้อความแล้ว" + ข้อความ)
 * หัวบอกสถานะติดตาม/วันนัด/สินค้าที่สนใจปัจจุบัน · ปุ่ม "บันทึกการติดต่อ" เปิด popup บันทึกของห้องนี้ (onLog)
 * โหมด fixture: อ่านจาก state.newLeadLogsDemo
 */
export function NewLeadHistoryModal({ lead: l, onLog }: { lead: NewLead; onLog: () => void }) {
  const { live, newLeadLogsDemo } = useAppState();
  const { handleAuthError } = useActions();
  const [got, setGot] = useState<{ rows: NewLeadLogJson[]; err: string } | null>(null);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getNewLeadHistory(l.msId).then(
      (rows) => {
        if (alive) setGot({ rows: rows ?? [], err: '' });
      },
      (e: unknown) => {
        if (alive && !handleAuthError(e)) setGot({ rows: [], err: 'โหลดประวัติไม่สำเร็จ: ' + errorMessage(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, l.msId, handleAuthError]);

  const rows = live ? (got?.rows ?? null) : demoNewLeadHistory(newLeadLogsDemo ?? [], l.msId);
  const list = rows ? rows.map(mapNlLog) : null;

  return (
    <>
      <div className="modal-h"><h3>ประวัติ · {l.name}</h3><CloseButton /></div>
      <div className="modal-b" id="nl-history">
        <div className="nl-follow-line">
          <StatusBadge status={l.followStatus} />
          {l.followStatus === 'callback' && l.callbackDate ? <span className="tag s-callback">นัดติดต่อ {fmtDate(l.callbackDate)}</span> : null}
          {l.interest ? <span className="sub">สนใจ: {l.interest}</span> : null}
        </div>
        {got?.err ? <div className="login-err">{got.err}</div> : null}
        {list === null ? (
          <div className="empty">กำลังโหลด…</div>
        ) : list.length ? (
          <ul className="timeline">
            {list.map((h) => (
              <li key={h.id} data-log={h.id}>
                <span className={`feed-ic ${h.type}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={h.type === 'call' ? PATHS.phone : PATHS.chat} /></svg></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="tl-head">
                    <b>{h.type === 'call' ? 'โทร' : 'แชต'}</b>
                    <span className="sub">{fmtDT(h.at)}{h.repName ? ` · ${h.repName}` : ''}{h.byName ? ` (บันทึกโดย ${h.byName})` : ''}</span>
                    {h.result ? <span className="tag">{h.result}</span> : null}
                    {h.worker ? <span className="tag nl-worker-tag">ส่งอัตโนมัติ</span> : null}
                    <StatusBadge status={h.statusAfter} />
                    {h.due ? <span className="tag s-callback">นัดติดต่อ {fmtDate(h.due)}</span> : null}
                  </div>
                  {h.note ? <div className="tl-note">{h.note}</div> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">ยังไม่มีบันทึกของห้องนี้</div>
        )}
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ปิด</button>
        <button className="btn primary" id="nl-history-log" onClick={onLog}>บันทึกการติดต่อ</button>
      </div>
    </>
  );
}
