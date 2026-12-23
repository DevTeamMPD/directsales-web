'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { runAiDraft } from '@/lib/api/ai';
import { errorMessage } from '@/lib/api/errors';
import { sendAiDrafts } from '@/lib/api/rpc';
import type { Lead } from '@/lib/api/types';
import { DRAFT_TONES, openSlots, replyWindowText, threadText, usedText, type DraftTone } from '@/lib/domain/aiDraft';
import {
  AI_BATCH_CONCURRENCY, AI_BATCH_MAX, applySendResult, batchCounts, batchHeadText, canCheck, canQueue, itemBadge, itemSub, newItem, nextToReview,
  sendSkipText, sendToast, type BatchItem,
} from '@/lib/domain/aiDraftBatch';
import { useActions } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/**
 * popup "AI ร่างข้อความ · N คน" (ล็อกอินจริงเท่านั้น) จากแถบเลือกของหน้า Direct Sale:
 * ร่างทีละคนผ่าน POST /api/ai/lead-draft (พร้อมกัน 3) → เซลล์ไล่ตรวจ/แก้ แล้วกด "ตรวจแล้ว" → "ส่งที่ตรวจแล้วเข้าคิว" (dsales_ai_draft_send)
 * เข้าคิว JST worker เดิมด้วยข้อความรายคน — ส่งเฉพาะรายการที่ตรวจแล้ว · แก้ข้อความหลังตรวจ = ต้องตรวจใหม่ · สูงสุด AI_BATCH_MAX คนต่อครั้ง
 */
export function AiDraftBatchModal({ leads, onSent }: { leads: ReadonlyArray<Pick<Lead, 'id' | 'name'>>; onSent?: () => void }) {
  const { once, toast, toastError, handleAuthError } = useActions();
  const { forUser, viewName } = useActor();
  const targets = useMemo(() => leads.slice(0, AI_BATCH_MAX), [leads]);
  const over = leads.length - targets.length;
  const [items, setItems] = useState<BatchItem[]>(() => targets.map(newItem));
  const [cur, setCur] = useState(0);
  const [tone, setTone] = useState<DraftTone>('friendly');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const alive = useRef(true);
  const started = useRef(false);

  const patch = useCallback((id: string, p: Partial<BatchItem>) => setItems((l) => l.map((it) => (it.id === id ? { ...it, ...p } : it))), []);
  const draftOne = useCallback(async (id: string, t: DraftTone) => {
    patch(id, { state: 'drafting', error: '', checked: false });
    try {
      const r = await runAiDraft(id, t);
      if (alive.current) patch(id, { state: r.result.should_send ? 'ready' : 'nosend', res: r, text: r.result.draft });
    } catch (e) {
      if (!alive.current || handleAuthError(e)) return;
      patch(id, { state: 'error', error: errorMessage(e) });
    }
  }, [patch, handleAuthError]);

  // เริ่มร่างทุกคนตอนเปิด (พร้อมกัน AI_BATCH_CONCURRENCY) — ครั้งเดียว
  useEffect(() => {
    alive.current = true;
    if (!started.current) {
      started.current = true;
      const ids = targets.map((l) => l.id);
      let next = 0;
      void Promise.all(Array.from({ length: Math.min(AI_BATCH_CONCURRENCY, ids.length) }, async () => {
        while (alive.current && next < ids.length) await draftOne(ids[next++], 'friendly');
      }));
    }
    return () => { alive.current = false; };
  }, [targets, draftOne]);

  const counts = batchCounts(items);
  const it = items[cur];
  const slots = it ? openSlots(it.text) : [];
  const busy = sending || !it;

  async function send() {
    await once('ai-draft-send', async () => {
      const picked = items.filter(canQueue);
      if (!picked.length) return;
      setSending(true);
      try {
        const res = await sendAiDrafts(picked.map((p) => ({ lead: p.id, text: p.text.trim(), ...(p.res?.result.offer ? { offer: p.res.result.offer } : {}), ...(p.res?.result.promo ? { promo: p.res.result.promo } : {}) })), forUser);
        setItems((l) => applySendResult(l, picked.map((p) => p.id), res));
        toast(sendToast(res));
        if (res.queued) onSent?.();
      } catch (e) {
        toastError(e);
      } finally {
        setSending(false);
        setConfirm(false);
      }
    });
  }

  return (
    <>
      <div className="modal-h">
        <h3>AI ร่างข้อความ · {items.length.toLocaleString('th-TH')} คน</h3>
        <span className="sub" id="adb-head">{batchHeadText(counts)}</span>
        <CloseButton />
      </div>
      <div className="modal-b adb">
        {over > 0 ? <div className="warn" id="adb-over">ร่างได้ครั้งละ {AI_BATCH_MAX} คน — อีก {over.toLocaleString('th-TH')} คนที่ติ๊กไว้ยังไม่ได้ร่าง</div> : null}
        {viewName ? <div className="sub">ส่งในนาม <b>{viewName}</b></div> : null}
        <div className="adb-grid">
          <div className="adb-list" id="adb-list" role="listbox" aria-label="ลูกค้าที่เลือก">
            {items.map((x, i) => {
              const b = itemBadge(x);
              return (
                <button key={x.id} type="button" role="option" aria-selected={i === cur} className={`adb-row${i === cur ? ' on' : ''}`} data-adb={x.id} onClick={() => setCur(i)}>
                  <span className="adb-row-h"><b>{x.name}</b><span className={`badge ${b.cls} plain`}>{b.text}</span></span>
                  <span className="sub adb-row-sub">{itemSub(x)}</span>
                </button>
              );
            })}
          </div>
          {it ? (
            <div className="adb-detail ai-draft" id="adb-detail">
              <div className="adb-detail-h"><b>{it.name}</b><span className="sub">{cur + 1} จาก {items.length}</span></div>
              {it.state === 'waiting' || it.state === 'drafting' ? <p className="help">AI กำลังอ่านแชต ประวัติซื้อ รอบซื้อ และข้อมูลสมาชิกของลูกค้า…</p> : null}
              {it.state === 'error' ? <div className="warn">ร่างไม่สำเร็จ: {it.error}</div> : null}
              {it.res?.result.summary.length ? (
                <div className="ai-draft-sum"><b>AI สรุปลูกค้า</b><ul>{it.res.result.summary.map((s, k) => <li key={k}>{s}</li>)}</ul></div>
              ) : null}
              {it.state === 'nosend' ? <div className="warn" id="adb-nosend">AI ไม่แนะนำให้ส่งข้อความตอนนี้: {it.res?.result.reason}</div> : null}
              {it.state === 'ready' && it.res ? (
                <>
                  {it.res.result.offer ? <div className="ai-draft-offer"><b>แนะนำเสนอ</b> {it.res.result.offer}{it.res.result.promo ? ` · โปร: ${it.res.result.promo}` : ''}</div> : null}
                  <div className="field">
                    <label htmlFor="adb-text">ข้อความ (แก้ได้ · แก้แล้วต้องกดตรวจใหม่)</label>
                    <textarea
                      className="textarea" id="adb-text" rows={7} value={it.text} disabled={sending || it.sent === 'queued'}
                      onChange={(e) => patch(it.id, { text: e.target.value, checked: false })}
                    />
                  </div>
                  {it.sent && it.sent !== 'queued' ? <div className="warn" id="adb-skip">ส่งไม่ได้: {sendSkipText(it.sent)}</div> : null}
                  {it.res.result.need ? <div className="warn">ต้องเช็กก่อนส่ง: {it.res.result.need}</div> : null}
                  {slots.length ? <div className="warn">ยังมีช่อง {slots.join(' ')} ที่ต้องเติมหรือลบก่อนกดตรวจแล้ว</div> : null}
                  {it.res.stock?.length ? <div className="ai-draft-stock">{it.res.stock.map((t) => <div key={t}>{t}</div>)}</div> : null}
                  {threadText(it.res.threadDays) ? <p className="help">{threadText(it.res.threadDays)}</p> : null}
                  {replyWindowText(it.res.replyHour) ? <p className="help">{replyWindowText(it.res.replyHour)}</p> : null}
                  <p className="help">{usedText(it.res.used)}</p>
                </>
              ) : null}
              <div className="adb-actions">
                <div className="seg" role="group" aria-label="โทนข้อความ">
                  {DRAFT_TONES.map(([k, label]) => (
                    <button key={k} type="button" className={tone === k ? 'active' : ''} aria-pressed={tone === k} onClick={() => setTone(k)}>{label}</button>
                  ))}
                </div>
                <button type="button" className="btn" id="adb-again" disabled={busy || it.state === 'drafting' || it.state === 'waiting' || it.sent === 'queued'} onClick={() => void draftOne(it.id, tone)}>ร่างใหม่</button>
                <span style={{ flex: 1 }} />
                {it.checked && it.sent !== 'queued' ? (
                  <button type="button" className="btn" id="adb-uncheck" disabled={sending} onClick={() => patch(it.id, { checked: false })}>ยกเลิกตรวจแล้ว</button>
                ) : null}
                <button
                  type="button" className="btn primary" id="adb-check" disabled={sending || !canCheck(it) || it.checked}
                  onClick={() => { patch(it.id, { checked: true, sent: null }); setCur(nextToReview(items.map((x) => (x.id === it.id ? { ...x, checked: true } : x)), cur)); }}
                >
                  {it.sent === 'queued' ? 'เข้าคิวแล้ว' : it.checked ? 'ตรวจแล้ว ✓' : 'ตรวจแล้ว · คนถัดไป →'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
        {confirm ? (
          <div className="warn" id="adb-confirm">
            ส่ง <b>{counts.sendable.toLocaleString('th-TH')}</b> ข้อความถึงลูกค้าจริงผ่าน JST ในนามแอดมินของร้าน — ระบบจะทยอยส่งตามคิว ยกเลิกได้ที่หน้าส่งข้อความก่อนถึงคิว
          </div>
        ) : null}
        <p className="help">ส่งเฉพาะรายการที่กด &quot;ตรวจแล้ว&quot; · รายการที่ AI ไม่แนะนำหรือยังมีช่องค้างจะไม่ถูกส่ง{counts.queued ? <> · <Link href="/outreach">ดูความคืบหน้าที่หน้าส่งข้อความ</Link></> : null}</p>
      </div>
      <div className="modal-f">
        <button type="button" className="btn" data-close>ปิด</button>
        {confirm ? (
          <>
            <button type="button" className="btn" id="adb-cancel" disabled={sending} onClick={() => setConfirm(false)}>ยังไม่ส่ง</button>
            <button type="button" className="btn primary" id="adb-send-yes" disabled={sending || !counts.sendable} onClick={() => void send()}>
              {sending ? 'กำลังเข้าคิว…' : `ยืนยันส่ง ${counts.sendable.toLocaleString('th-TH')} รายการ`}
            </button>
          </>
        ) : (
          <button type="button" className="btn primary" id="adb-send" disabled={!counts.sendable} onClick={() => setConfirm(true)}>
            ส่งที่ตรวจแล้วเข้าคิว ({counts.sendable.toLocaleString('th-TH')})
          </button>
        )}
      </div>
    </>
  );
}
