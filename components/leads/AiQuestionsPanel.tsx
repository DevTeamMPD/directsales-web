'use client';

import { useState } from 'react';
import { AiDraftModal } from '@/components/modals/AiDraftModal';
import { CustomerModal } from '@/components/modals/CustomerModal';
import { answerAiQuestion } from '@/lib/api/rpc';
import { ANSWER_MAX_CHARS, canSaveAnswer, waitingText, type AiQuestionJson } from '@/lib/domain/aiQuestions';
import { BRAND } from '@/lib/constants';
import { fmtDate } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * แท็บ "รอเซลล์ตอบ" (หน้า Direct Sale, ล็อกอินจริงเท่านั้น): คำถามของลูกค้าที่ AI ตอบจากข้อมูลไม่ได้
 * เซลล์พิมพ์คำตอบ → บันทึก → AI ใช้คำตอบนั้นร่างข้อความ (เปิดป๊อปอัป AI ร่างข้อความต่อทันที) · ไม่ส่งข้อความเอง
 */
export function AiQuestionsPanel({ rows, loading, status, onStatus, onChanged }: {
  rows: AiQuestionJson[]; loading: boolean; status: 'open' | 'answered';
  onStatus: (s: 'open' | 'answered') => void; onChanged: () => void;
}) {
  const { leads, today, isAdmin } = useAppState();
  const { once, openModal, toast, toastError } = useActions();
  const [text, setText] = useState<Record<string, string>>({});
  const has = (leadId: string) => leads.some((l) => l.id === leadId);

  const save = (q: AiQuestionJson, thenDraft: boolean) => once(`aiq:${q.id}`, async () => {
    try {
      await answerAiQuestion(q.id, (text[q.id] ?? '').trim());
      toast('บันทึกคำตอบแล้ว · AI จะใช้คำตอบนี้ตอนร่างข้อความ');
      onChanged();
      if (thenDraft && has(q.leadId)) openModal(<AiDraftModal id={q.leadId} />);
    } catch (e) { toastError(e); }
  });
  const dismiss = (q: AiQuestionJson) => once(`aiq:${q.id}`, async () => {
    try {
      await answerAiQuestion(q.id, null, true);
      toast('ปิดคำถามนี้แล้ว');
      onChanged();
    } catch (e) { toastError(e); }
  });

  return (
    <section className="aiq" id="aiq-panel">
      <div className="aiq-head">
        <p className="help">คำถามของลูกค้าที่ AI หาคำตอบในข้อมูลสินค้าไม่เจอ · พิมพ์คำตอบไว้ แล้ว AI จะใช้คำตอบนั้นร่างข้อความให้ (รายการเข้ามาเมื่อมีคนกด AI ร่างข้อความ)</p>
        <div className="seg" role="tablist" id="aiq-status">
          <button type="button" role="tab" aria-selected={status === 'open'} className={status === 'open' ? 'active' : ''} onClick={() => onStatus('open')}>ยังไม่ได้ตอบ</button>
          <button type="button" role="tab" aria-selected={status === 'answered'} className={status === 'answered' ? 'active' : ''} onClick={() => onStatus('answered')}>ตอบแล้ว</button>
        </div>
      </div>
      {loading && !rows.length ? <p className="help" id="aiq-loading">กำลังโหลด…</p> : null}
      {!loading && !rows.length ? <p className="empty" id="aiq-empty">{status === 'open' ? 'ไม่มีคำถามที่รอคำตอบ' : 'ยังไม่มีคำถามที่ตอบแล้ว'}</p> : null}
      <ul className="aiq-list">
        {rows.map((q) => {
          const val = text[q.id] ?? '';
          return (
            <li key={q.id} className="card aiq-item" data-id={q.id}>
              <div className="aiq-top">
                <button type="button" className="link cust-name" disabled={!has(q.leadId)} onClick={() => openModal(<CustomerModal id={q.leadId} />)}>{q.name}</button>
                <span className="tag">{BRAND[q.brand as keyof typeof BRAND] ?? q.brand}</span>
                {isAdmin && q.ownerName ? <span className="muted">เซลล์: {q.ownerName}</span> : null}
                <span className="aiq-wait muted">{q.status === 'open' ? waitingText(q.askedDate, today) : `ตอบเมื่อ ${fmtDate(q.answeredDate)}${q.answeredBy ? ` · ${q.answeredBy}` : ''}`}</span>
              </div>
              <div className="aiq-q"><b>AI ตอบไม่ได้:</b> {q.question}</div>
              {q.quote ? <blockquote className="aiq-quote">{q.quote}</blockquote> : null}
              {q.status === 'open' ? (
                <>
                  <textarea
                    className="textarea aiq-answer" rows={2} maxLength={ANSWER_MAX_CHARS} placeholder="พิมพ์คำตอบที่ถูกต้อง เช่น ตัวเครื่องหนัก 4.2 กก."
                    aria-label={`คำตอบสำหรับ ${q.name}`} value={val} onChange={(e) => setText((t) => ({ ...t, [q.id]: e.target.value }))}
                  />
                  <div className="aiq-actions">
                    <button type="button" className="btn primary" disabled={!canSaveAnswer(val) || !has(q.leadId)} onClick={() => save(q, true)}>บันทึก + ให้ AI ร่างข้อความ</button>
                    <button type="button" className="btn" disabled={!canSaveAnswer(val)} onClick={() => save(q, false)}>บันทึกคำตอบ</button>
                    <button type="button" className="btn" onClick={() => dismiss(q)}>ไม่ต้องตอบ</button>
                  </div>
                </>
              ) : (
                <div className="aiq-ans"><b>คำตอบ:</b> {q.answer}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
