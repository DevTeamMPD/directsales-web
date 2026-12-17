'use client';

import { useEffect, useMemo, useState } from 'react';
import { CloseButton } from '@/components/ui/CloseButton';
import { errorMessage } from '@/lib/api/errors';
import { getTemplates, getWorkerStatus, previewNewLeadSend, sendNewLeads } from '@/lib/api/rpc';
import type { NewLeadPreviewRow, Template, WorkerStatus } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE, type Brand } from '@/lib/constants';
import {
  demoNewLeadPreview, demoNewLeadSend, NL_TEMPLATE_HELP, nlDefaultBrand, nlSendDoneText, nlSkipText, splitNlPreview,
} from '@/lib/domain/newLeadFollow';
import type { NewLead } from '@/lib/domain/newLeads';
import { activeTemplates, channelLabel, workerBanners } from '@/lib/domain/outreach';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';

/** พิมพ์แล้วรอเท่านี้ก่อนสร้างตัวอย่างใหม่ (ไม่ยิง RPC ทุกตัวอักษร — RPC ตรวจได้ถึง 50 ห้องต่อครั้งบน DB จริง) */
const PREVIEW_DEBOUNCE_MS = 900;
/** แสดงข้อความเต็มของ 5 ห้องแรก ที่เหลือพับไว้ */
const EXPANDED = 5;

/**
 * popup ส่งข้อความของลูกค้าใหม่ (1 ห้องจากปุ่มในแถว / หลายห้องจากแถบการเลือก) — spec ข้อ 5, 6
 * - กล่องข้อความคือสิ่งที่ส่ง · เลือก template (ตามแบรนด์) = เติมลงกล่องให้แก้ต่อ และส่ง template id ไปตรวจแบรนด์ (wrong_brand)
 * - ตัวอย่างรายห้องหลังแทนค่าตัวแปร ({ชื่อ} {ร้าน} {โฆษณา}) + ห้องที่ข้ามพร้อมเหตุผล (เลยกรอบส่งของ Meta ฯลฯ) — ไม่เขียนอะไร
 * - แถวของห้องที่ผู้ใช้ไม่มีสิทธิ์เห็นกลับมาแค่ ms_id + skip (ชื่อ/เพจ/ข้อความ = null) → แสดงชื่อจากแถวที่เลือก หรือ "ห้อง <ms_id>"
 * - ส่ง = dsales_new_lead_send (คิว kind new_lead ไม่มีเบอร์ · ไม่เข้า Direct Sale) → toast + onSent (ล้างที่เลือก, โหลดใหม่)
 * - หัวหน้าในมุมมองเซลล์ = ส่งในนามเซลล์คนนั้น (เฉพาะห้องของเซลล์คนนั้น) · แถบเตือน worker แบบ popup ส่งข้อความเดิม
 * - ที่ว่างของปุ่ม "ให้ AI ร่าง" (spec ข้อ 7 อนาคต) = แถว .nl-send-tools ข้างช่องเลือก template
 * โหมด fixture: template ตัวอย่าง + ตัวอย่างจาก state.newLeadsDemo · ส่ง = ห้องเป็น "รอส่ง" ในหน่วยความจำ
 */
export function NewLeadSendModal({ leads, onSent }: { leads: NewLead[]; onSent: () => void }) {
  const { live, outreachDemo, today, isAdmin, newLeadsDemo, newLeadLogsDemo } = useAppState();
  const { toast, toastError, handleAuthError, once, closeModal, dispatch } = useActions();
  const seq = useModalSeq();
  const { forUser, actorId, viewName } = useActor();
  const ids = useMemo(() => leads.map((l) => l.msId), [leads]);
  const [brand, setBrand] = useState<Brand>(() => nlDefaultBrand(leads));
  const [liveTemplates, setLiveTemplates] = useState<{ brand: Brand; list: Template[] } | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [text, setText] = useState('');
  const [textKey, setTextKey] = useState('');
  const [livePreview, setLivePreview] = useState<{ key: string; rows: NewLeadPreviewRow[] } | null>(null);
  const [tplErr, setTplErr] = useState('');
  const [previewErr, setPreviewErr] = useState('');
  const [sending, setSending] = useState(false);
  const [liveWorker, setLiveWorker] = useState<WorkerStatus | null>(null);
  const workerWarns = workerBanners(live ? liveWorker : outreachDemo?.worker).filter((b) => b.kind === 'warn').map((b) => b.text);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getWorkerStatus().then(
      (w) => {
        if (alive) setLiveWorker(w);
      },
      (e: unknown) => {
        handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setTplErr('');
    getTemplates(brand, 'new_lead').then(
      (list) => {
        if (alive) setLiveTemplates({ brand, list: list || [] });
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setTplErr('โหลด template ไม่สำเร็จ: ' + errorMessage(e));
        setLiveTemplates({ brand, list: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, brand, handleAuthError]);

  const templates = useMemo(() => {
    if (!live) return activeTemplates(outreachDemo?.templates ?? [], brand, 'new_lead');
    return liveTemplates?.brand === brand ? activeTemplates(liveTemplates.list, brand, 'new_lead') : null;
  }, [live, outreachDemo, liveTemplates, brand]);
  const template = templates?.find((t) => t.id === templateId) ?? null;
  const tplId = template?.id ?? null;

  // พิมพ์เสร็จ 900 ms แล้วค่อยสร้างตัวอย่าง (เลือก template = ตั้งทันที)
  useEffect(() => {
    if (text === textKey) return;
    const t = setTimeout(() => setTextKey(text), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, textKey]);

  const previewKey = textKey.trim() ? `${tplId ?? ''}|${textKey}|${ids.join(',')}` : '';
  useEffect(() => {
    if (!live || !previewKey) return;
    let alive = true;
    setPreviewErr('');
    previewNewLeadSend(ids, tplId, textKey, forUser).then(
      (r) => {
        if (alive) setLivePreview({ key: previewKey, rows: r || [] });
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setPreviewErr('สร้างตัวอย่างข้อความไม่สำเร็จ: ' + errorMessage(e));
        setLivePreview({ key: previewKey, rows: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [live, previewKey, ids, tplId, textKey, forUser, handleAuthError]);

  const preview = useMemo<NewLeadPreviewRow[] | null>(() => {
    if (!previewKey) return null;
    if (!live) return demoNewLeadPreview(newLeadsDemo ?? [], ids, { template, text: textKey, actor: actorId, any: isAdmin && !forUser, admin: isAdmin, today });
    return livePreview?.key === previewKey ? livePreview.rows : null;
  }, [live, previewKey, newLeadsDemo, ids, template, textKey, actorId, isAdmin, forUser, today, livePreview]);
  const { send, skip } = splitNlPreview(preview ?? []);
  const stale = text !== textKey;
  /** ชื่อที่แสดงของแถวตัวอย่าง: ชื่อจาก RPC → ชื่อจากแถวที่เลือก → "ห้อง <ms_id>" (แถวที่ไม่มีสิทธิ์เห็นได้แค่ ms_id + skip) */
  const nameOf = (r: NewLeadPreviewRow): string =>
    r.name || leads.find((l) => l.msId === String(r.ms_id))?.name || `ห้อง ${String(r.ms_id)}`;

  const pickTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates?.find((x) => x.id === id);
    if (t) {
      setText(t.body);
      setTextKey(t.body);
    }
  };

  async function onSend() {
    if (!previewKey || stale || !send.length) return;
    if (!live) {
      const r = demoNewLeadSend(newLeadsDemo ?? [], preview ?? []);
      dispatch({ type: 'setNewLeadsDemo', rows: r.rows, logs: newLeadLogsDemo ?? [] });
      closeModal(seq);
      toast(`${nlSendDoneText(r.result)} (${FIXTURE_NO_WRITE})`);
      onSent();
      return;
    }
    await once('nl-send', async () => {
      setSending(true);
      try {
        const res = await sendNewLeads(ids, tplId, textKey, forUser);
        closeModal(seq);
        toast(nlSendDoneText(res));
        onSent();
      } catch (e) {
        toastError(e);
      } finally {
        setSending(false);
      }
    });
  }

  return (
    <>
      <div className="modal-h">
        <h3>ส่งข้อความ{leads.length === 1 ? ` · ${leads[0].name}` : ''}</h3>
        {leads.length > 1 ? <span className="tag">เลือก {leads.length.toLocaleString('th-TH')} ห้อง</span> : null}
        <CloseButton />
      </div>
      <div className="modal-b">
        <div className="form-grid nl-send-tools">
          <div className="field">
            <label htmlFor="nl-send-brand">แบรนด์ของ template</label>
            <select className="select" id="nl-send-brand" value={brand} disabled={sending} onChange={(e) => { setBrand(e.target.value as Brand); setTemplateId(''); }}>
              {(Object.keys(BRAND) as Brand[]).map((b) => <option key={b} value={b}>{BRAND[b]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="nl-send-template">Template</label>
            <select className="select" id="nl-send-template" value={template?.id ?? ''} disabled={sending || templates === null} onChange={(e) => pickTemplate(e.target.value)}>
              <option value="">{templates === null ? 'กำลังโหลด…' : 'พิมพ์ข้อความเอง'}</option>
              {templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          {/* spec ข้อ 7: ปุ่ม "ให้ AI ร่าง" จะวางในแถวนี้ (เติมลงกล่องข้อความด้านล่าง) — ยังไม่ทำในงานนี้ */}
        </div>
        <div className="field">
          <label htmlFor="nl-send-text">ข้อความ</label>
          <textarea className="textarea" id="nl-send-text" rows={5} value={text} disabled={sending} placeholder="พิมพ์ข้อความ หรือเลือก template ด้านบนแล้วแก้ต่อ"
            onChange={(e) => setText(e.target.value)} />
          <p className="help">{NL_TEMPLATE_HELP}</p>
        </div>
        {viewName ? <div className="demo-note" id="nl-send-as">ส่งในนาม <b>{viewName}</b> · เฉพาะห้องของเซลล์คนนี้</div> : null}
        {workerWarns.map((t) => <div key={t} className="warn" data-banner="warn">{t}</div>)}
        {tplErr ? <div className="login-err">{tplErr}</div> : null}
        {previewErr ? <div className="login-err">{previewErr}</div> : null}
        {!previewKey ? (
          <div className="empty" style={{ padding: 24 }}>พิมพ์ข้อความหรือเลือก template เพื่อดูตัวอย่าง</div>
        ) : preview === null || stale ? (
          <div className="empty" style={{ padding: 24 }}>กำลังสร้างตัวอย่างข้อความ…</div>
        ) : (
          <>
            <div className="sub" id="nl-send-summary">จะส่ง <b>{send.length.toLocaleString('th-TH')}</b> ห้อง · ข้าม <b>{skip.length.toLocaleString('th-TH')}</b> ห้อง</div>
            {send.length ? (
              <div id="nl-send-list">
                {send.map((r, i) => (
                  <details key={String(r.ms_id)} className="list-row" open={i < EXPANDED} data-preview={String(r.ms_id)} style={{ display: 'block' }}>
                    <summary style={{ cursor: 'pointer' }}>
                      <b>{nameOf(r)}</b> <span className="tag">{channelLabel(r.provider, r.page)}</span>
                    </summary>
                    <div className="tl-note" style={{ whiteSpace: 'pre-wrap' }}>{r.message ?? ''}</div>
                  </details>
                ))}
              </div>
            ) : null}
            {skip.length ? (
              <div id="nl-skip-list">
                <div className="sub"><b>ข้าม (ไม่ส่ง)</b></div>
                {skip.map((r) => (
                  <div key={String(r.ms_id)} className="list-row" data-skip={String(r.ms_id)} style={{ flexWrap: 'wrap', rowGap: 4 }}>
                    <div style={{ minWidth: 150 }}><b>{nameOf(r)}</b></div>
                    <span className="badge s-lost">{nlSkipText(r.skip)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
        <p className="help">ส่งทีละข้อความผ่าน JST ในนามแอดมินของร้าน · ไม่เข้า Direct Sale และไม่นับค่าคอม · Facebook/Instagram ส่งได้เฉพาะห้องที่ลูกค้าทักมาไม่เกิน 7 วัน</p>
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ยกเลิก</button>
        <button className="btn primary" id="nl-send-go" disabled={sending || stale || !send.length} onClick={() => void onSend()}>
          {sending ? 'กำลังส่ง…' : `ส่ง ${send.length.toLocaleString('th-TH')} ห้อง`}
        </button>
      </div>
    </>
  );
}
