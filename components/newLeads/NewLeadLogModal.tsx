'use client';

import { useRef, useState, type FormEvent } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { logNewLead } from '@/lib/api/rpc';
import type { ContactType } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import { LOG_RESULTS } from '@/lib/domain/log';
import {
  buildNlLog, demoNewLeadLog, demoNowIso, initialNlLogForm, NL_STATUS_OPTIONS, nlLogDoneText, nlWho, validateNlLog,
  type NlLogField, type NlLogForm, type NlLogStatus,
} from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/**
 * popup บันทึกการติดต่อของห้องลูกค้าใหม่ (ต้นแบบ LogModal ของ Direct Sale — ไม่มีห้ามโทร/คัดออก และเลขบิลไม่บังคับ)
 * → dsales_new_lead_log (ไม่เขียน dsales_interactions / ไม่นับค่าคอม) · หัวหน้าในมุมมองเซลล์ = บันทึกในนามเซลล์คนนั้น (p_for)
 * โหมด fixture: เขียนลง state (setNewLeadsDemo) แล้ว toast ต่อท้ายว่าไม่ได้บันทึกลง Supabase
 * onDone = ให้แผงโหลดรายการ/จำนวนใหม่หลังบันทึกจริง
 */
export function NewLeadLogModal({ lead: l, type, onDone }: { lead: NewLead; type: ContactType; onDone: () => void }) {
  const { today, live, meId, reps, newLeadsDemo, newLeadLogsDemo } = useAppState();
  const { closeModal, toast, toastError, once, dispatch } = useActions();
  const { forUser } = useActor();
  const seq = useModalSeq();
  const [f, setF] = useState<NlLogForm>(() => initialNlLogForm(l, type, today));
  const cbRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<NlLogForm>) => setF((x) => ({ ...x, ...patch }));
  const focusField = (field: NlLogField) => ({ callback: cbRef, note: noteRef, amount: amountRef })[field].current?.focus();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bad = validateNlLog(f, today);
    if (bad) {
      toast(bad.msg);
      focusField(bad.field);
      return;
    }
    const input = buildNlLog(f, l.msId, { followStatus: l.followStatus, today });
    const done = nlLogDoneText(input.status);
    if (!live) {
      const who = nlWho({ ownerId: l.ownerId, meId, forUser, reps, at: demoNowIso(today) });
      const next = demoNewLeadLog(newLeadsDemo ?? [], newLeadLogsDemo ?? [], input, who);
      dispatch({ type: 'setNewLeadsDemo', rows: next.rows, logs: next.logs });
      closeModal(seq);
      toast(`${done} (${FIXTURE_NO_WRITE})`);
      return;
    }
    await once(`nl-log-${l.msId}`, async () => {
      try {
        await logNewLead(input, forUser);
        closeModal(seq);
        toast(done);
        onDone();
      } catch (err) {
        toastError(err);
      }
    });
  }

  return (
    <>
      <div className="modal-h"><h3>บันทึก · {l.name}</h3><CloseButton /></div>
      <form id="nl-log-form" noValidate onSubmit={onSubmit}>
        <div className="modal-b">
          <div className="field">
            <label>ช่องทาง</label>
            <div className="seg" id="nl-seg">
              {(['call', 'chat'] as const).map((t) => (
                <button key={t} type="button" data-t={t} className={f.type === t ? 'active' : ''} onClick={() => set({ type: t, result: LOG_RESULTS[t][0] })}>
                  {t === 'call' ? 'โทร' : 'แชต'}
                </button>
              ))}
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="nl-f-res">ผลการติดต่อ</label>
              <select className="select" id="nl-f-res" value={f.result} onChange={(e) => set({ result: e.target.value })}>
                {LOG_RESULTS[f.type].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="nl-f-status">สถานะลูกค้าหลังบันทึก</label>
              <select className="select" id="nl-f-status" value={f.status} onChange={(e) => set({ status: e.target.value as NlLogStatus })}>
                {NL_STATUS_OPTIONS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </div>
            <div className="field wide" id="nl-cb-wrap" hidden={f.status !== 'callback'}>
              <label htmlFor="nl-f-cb">วันที่นัดติดต่อ <span className="req">*</span></label>
              <input className="input" type="date" id="nl-f-cb" ref={cbRef} min={today} value={f.callback} onChange={(e) => set({ callback: e.target.value })} />
            </div>
            <div className="field wide">
              <label htmlFor="nl-f-interest">สินค้าที่ลูกค้าสนใจ</label>
              <input className="input" id="nl-f-interest" value={f.interest} placeholder="เช่น คอก Homie 180, เก้าอี้หัดนั่ง" onChange={(e) => set({ interest: e.target.value })} />
            </div>
            <div className="field wide" id="nl-won-wrap" hidden={f.status !== 'won'}>
              <label htmlFor="nl-f-bills">เลขบิลที่ขายได้ (ไม่บังคับ คั่นหลายบิลด้วยจุลภาค)</label>
              <input className="input" id="nl-f-bills" value={f.bills} placeholder="เช่น 312345, 312399" onChange={(e) => set({ bills: e.target.value })} />
              <label htmlFor="nl-f-amount" style={{ marginTop: 8 }}>ยอดที่ปิดได้ (บาท)</label>
              <input className="input" id="nl-f-amount" ref={amountRef} type="number" min="0" step="1" value={f.amount} onChange={(e) => set({ amount: e.target.value })} />
              <label htmlFor="nl-f-closed" style={{ marginTop: 8 }}>วันที่ปิดการขาย</label>
              <input className="input" id="nl-f-closed" type="date" value={f.closed} onChange={(e) => set({ closed: e.target.value })} />
            </div>
            <div className="field wide">
              <label htmlFor="nl-f-note">หมายเหตุ <span className="req" hidden={f.status !== 'lost'}>* ใส่เหตุผล</span></label>
              <textarea className="textarea" id="nl-f-note" ref={noteRef} placeholder="สรุปสิ่งที่คุยกับลูกค้า" value={f.note} onChange={(e) => set({ note: e.target.value })} />
            </div>
          </div>
          <p className="help" id="nl-log-help">ยอดนี้ไม่นับเป็นค่าคอม Direct Sale · บันทึกของลูกค้าใหม่แยกจากหน้า Direct Sale</p>
        </div>
        <div className="modal-f">
          <button type="button" className="btn" data-close>ยกเลิก</button>
          <button className="btn primary" id="nl-log-save">บันทึก</button>
        </div>
      </form>
    </>
  );
}
