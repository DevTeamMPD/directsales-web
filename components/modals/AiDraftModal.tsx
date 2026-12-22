'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { runAiDraft } from '@/lib/api/ai';
import { DRAFT_TONES, openSlots, replyWindowText, threadText, usedText, type DraftResponse, type DraftTone } from '@/lib/domain/aiDraft';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { CustomerModal } from './CustomerModal';

/**
 * popup "AI ร่างข้อความ" (ล็อกอินจริงเท่านั้น · เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกลีด): เปิดจากป๊อปอัปลูกค้า
 * → POST /api/ai/lead-draft → สรุปลูกค้า + ร่างข้อความ 1 ข้อความที่แก้ได้ · ไม่ส่งข้อความเอง: เซลล์คัดลอกไปวางในแชต JST
 * ร่างครั้งแรกตอนเปิด · เปลี่ยนโทนหรือกด "ร่างใหม่" = เรียก AI อีกครั้ง (นับเพดานต่อวัน)
 */
export function AiDraftModal({ id }: { id: string }) {
  const { leads } = useAppState();
  const { once, openModal, toast, toastError } = useActions();
  const lead = leads.find((x) => x.id === id);
  const [tone, setTone] = useState<DraftTone>('friendly');
  const [busy, setBusy] = useState(true);
  const [res, setRes] = useState<DraftResponse | null>(null);
  const [text, setText] = useState('');
  const started = useRef(false);

  const run = useCallback(async (t: DraftTone) => {
    await once(`ai-draft:${id}`, async () => {
      setBusy(true);
      try {
        const r = await runAiDraft(id, t);
        setRes(r);
        setText(r.result.draft);
      } catch (e) {
        toastError(e);
      } finally {
        setBusy(false);
      }
    });
  }, [id, once, toastError]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run('friendly');
  }, [run]);

  if (!lead) return null;
  const slots = openSlots(text);
  const pickTone = (t: DraftTone) => {
    if (busy || t === tone) return;
    setTone(t);
    void run(t);
  };
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => toast(slots.length ? `คัดลอกแล้ว · อย่าลืมเติม ${slots.join(' ')} ก่อนส่ง` : 'คัดลอกข้อความแล้ว · วางในแชต JST ได้เลย'),
      () => toast('คัดลอกไม่ได้ · เลือกข้อความแล้วคัดลอกเอง'),
    );
  };

  return (
    <>
      <div className="modal-h"><h3>AI ร่างข้อความ · {lead.name}</h3><CloseButton /></div>
      <div className="modal-b ai-draft">
        {busy && !res ? <p className="help" id="ad-loading">AI กำลังอ่านแชต ประวัติซื้อ รอบซื้อ และข้อมูลสมาชิกของลูกค้า…</p> : null}
        {res ? (
          <>
            {res.result.summary.length ? (
              <div className="ai-draft-sum" id="ad-summary">
                <b>AI สรุปลูกค้า</b>
                <ul>{res.result.summary.map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
            ) : null}
            {res.result.should_send ? (
              <>
                {res.result.offer ? <div className="ai-draft-offer" id="ad-offer"><b>แนะนำเสนอ</b> {res.result.offer}{res.result.promo ? <span id="ad-promo"> · โปร: {res.result.promo}</span> : null}</div> : null}
                <div className="field">
                  <label>โทนข้อความ</label>
                  <div className="seg" id="ad-tone">
                    {DRAFT_TONES.map(([k, label]) => (
                      <button key={k} type="button" data-tone={k} className={tone === k ? 'active' : ''} disabled={busy} onClick={() => pickTone(k)}>{label}</button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="ad-text">ข้อความ (แก้ได้ก่อนคัดลอก)</label>
                  <textarea className="textarea" id="ad-text" rows={6} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
                </div>
                {res.result.need ? <div className="warn" id="ad-need">ต้องเช็กก่อนส่ง: {res.result.need}</div> : null}
                {slots.length ? <div className="warn" id="ad-slots">ยังมีช่อง {slots.join(' ')} ที่ต้องเติมหรือลบก่อนส่ง — AI ไม่แต่งราคาและโปรเอง</div> : null}
                {res.result.reason ? <p className="help" id="ad-reason">เหตุผล: {res.result.reason}</p> : null}
                {threadText(res.threadDays) ? <p className="help" id="ad-thread">{threadText(res.threadDays)}</p> : null}
                {replyWindowText(res.replyHour) ? <p className="help" id="ad-time">{replyWindowText(res.replyHour)} — ส่งช่วงนี้มีโอกาสได้คำตอบมากกว่า</p> : null}
              </>
            ) : (
              <div className="warn" id="ad-nosend">AI ไม่แนะนำให้ส่งข้อความตอนนี้: {res.result.reason}</div>
            )}
            {res.stock?.length ? <div className="ai-draft-stock" id="ad-stock">{res.stock.map((t) => <div key={t}>{t}</div>)}</div> : null}
            <p className="help" id="ad-used">{usedText(res.used)}</p>
          </>
        ) : null}
        <p className="help">AI ไม่ส่งข้อความเอง · คัดลอกแล้วเปิดแชตของลูกค้าใน JST เพื่อวางและส่ง</p>
      </div>
      <div className="modal-f">
        <button type="button" className="btn" id="ad-back" onClick={() => openModal(<CustomerModal id={id} />)}>กลับ</button>
        <button type="button" className="btn" id="ad-again" disabled={busy} onClick={() => void run(tone)}>{busy ? 'กำลังร่าง…' : 'ร่างใหม่'}</button>
        <button type="button" className="btn primary" id="ad-copy" disabled={busy || !text.trim() || !res?.result.should_send} onClick={copy}>คัดลอกข้อความ</button>
      </div>
    </>
  );
}
