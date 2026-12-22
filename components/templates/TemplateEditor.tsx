'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { TemplateAudience, TemplateUsage } from '@/lib/api/types';
import { BRAND, type Brand } from '@/lib/constants';
import { renderTemplate, stamp, TEMPLATE_VARS } from '@/lib/domain/outreach';
import {
  AUDIENCE_LABEL, AUDIENCES, BODY_MAX, NAME_MAX, insertVar, previewValues, rfmDefaults, toggleAudience, usageFor, type TplForm,
} from '@/lib/domain/templates';
import { useAppState } from '@/lib/state/AppProvider';

interface Props {
  form: TplForm;
  onChange: (f: TplForm) => void;
  usage: ReadonlyArray<TemplateUsage>;
  /** กดการ์ดอื่น/สร้างใหม่ระหว่างแก้ค้าง → แสดงแถบเตือน */
  pending: boolean;
  onDiscard: () => void;
  onKeep: () => void;
  err: string;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

/** แผงแก้ไข template (ขวา / bottom sheet บนมือถือ) — spec 2026-12-14 ข้อ 4 */
export function TemplateEditor({ form, onChange, usage, pending, onDiscard, onKeep, err, saving, onSave, onCancel }: Props) {
  const { rfmConfig } = useAppState();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<TemplateAudience>('customer');
  const shown: TemplateAudience = form.audience.includes(view) ? view : form.audience[0] ?? 'customer';
  const preview = renderTemplate(form.body, previewValues(shown));
  const set = (patch: Partial<TplForm>) => onChange({ ...form, ...patch });
  const u = form.id ? usageFor(usage, form.id) : null;
  const rfm = form.id ? rfmDefaults(rfmConfig, form.id) : [];

  function insert(token: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? form.body.length;
    const end = el?.selectionEnd ?? start;
    const r = insertVar(form.body, start, end, token);
    set({ body: r.text });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.caret, r.caret);
    });
  }

  return (
    <form className="panel tpl-editor" id="tpl-form" noValidate onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <div className="panel-h">
        <h2>{form.kind === 'promo' ? (form.id ? 'แก้ไขโปรโมชั่น' : 'สร้างโปรโมชั่นใหม่') : form.id ? 'แก้ไข template' : 'สร้าง template ใหม่'}</h2>
        {form.id && form.updatedAt ? <span className="sub">แก้ล่าสุด {stamp(form.updatedAt)}</span> : null}
        <button type="button" className="icon-btn tpl-close" aria-label="ปิด" onClick={onCancel}>✕</button>
      </div>
      <div className="panel-b tpl-fields">
        {pending ? (
          <div className="warn tpl-dirty" id="tpl-dirty" role="alert">
            <span>มีการแก้ไขที่ยังไม่บันทึก</span>
            <span className="toolbar">
              <button type="button" className="btn sm danger" id="tpl-discard" onClick={onDiscard}>ทิ้งการแก้ไข</button>
              <button type="button" className="btn sm" id="tpl-keep" onClick={onKeep}>กลับไปแก้</button>
            </span>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="tpl-name">ชื่อ template</label>
          <input className="input" id="tpl-name" maxLength={NAME_MAX} placeholder="เช่น ทักลูกค้าเก่า 6 เดือน" value={form.name} disabled={saving} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="form-grid">
          <div className="field">
            <span className="field-lbl">แบรนด์</span>
            <div className="seg" role="group" aria-label="แบรนด์ของ template">
              {(Object.keys(BRAND) as Brand[]).map((b) => (
                <button key={b} type="button" data-tpl-brand={b} className={form.brand === b ? 'active' : ''} aria-pressed={form.brand === b} disabled={saving} onClick={() => set({ brand: b })}>
                  {BRAND[b]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-lbl">ใช้กับ</span>
            <div className="tpl-aud" role="group" aria-label="ใช้กับ">
              {AUDIENCES.map((a) => (
                <label key={a}>
                  <input type="checkbox" data-tpl-aud={a} checked={form.audience.includes(a)} disabled={saving} onChange={() => set({ audience: toggleAudience(form.audience, a) })} />
                  {AUDIENCE_LABEL[a]}
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="field">
          <div className="tpl-body-h">
            <label htmlFor="tpl-body">ข้อความ</label>
            <span className={`sub num${form.body.trim().length > BODY_MAX ? ' bad' : ''}`} id="tpl-count">
              {form.body.length.toLocaleString('th-TH')} / {BODY_MAX.toLocaleString('th-TH')}
            </span>
          </div>
          <div className="tpl-vars" role="group" aria-label="แทรกตัวแปร">
            {TEMPLATE_VARS.map((v) => (
              <button key={v.key} type="button" className="chip" data-tpl-var={v.key} title={v.label} disabled={saving} onClick={() => insert(v.key)}>
                {v.key}{v.key === '{โฆษณา}' ? <span className="count">ลูกค้าใหม่เท่านั้น</span> : null}
              </button>
            ))}
          </div>
          <textarea ref={bodyRef} className="textarea" id="tpl-body" rows={6} placeholder="พิมพ์ข้อความ กดปุ่มด้านบนเพื่อแทรกตัวแปร" value={form.body} disabled={saving} onChange={(e) => set({ body: e.target.value })} />
        </div>
        {form.body.trim() ? (
          <div className="chk" id="tpl-preview">
            <div className="chk-h">
              <b>ตัวอย่าง</b>
              {form.audience.length > 1 ? (
                <div className="seg" role="group" aria-label="ตัวอย่างของ">
                  {form.audience.map((a) => (
                    <button key={a} type="button" data-tpl-view={a} className={shown === a ? 'active' : ''} aria-pressed={shown === a} onClick={() => setView(a)}>{AUDIENCE_LABEL[a]}</button>
                  ))}
                </div>
              ) : (
                <span className="sub">{AUDIENCE_LABEL[shown]}</span>
              )}
            </div>
            <div className="tpl-bubble">{preview.text}</div>
            {preview.unknown.length ? <div className="sub bad">ไม่รู้จักตัวแปร {preview.unknown.join(' ')} — จะส่งตามที่พิมพ์</div> : null}
          </div>
        ) : null}
        {form.id ? (
          <div className="tpl-usage" id="tpl-usage">
            <b>ถูกใช้ที่ไหนบ้าง</b>
            <div className="sub">{u ? `ส่งเป็นชุดแล้ว ${u.batches.toLocaleString('th-TH')} ชุด · ล่าสุด ${stamp(u.lastUsedAt)}` : 'ยังไม่เคยใช้ส่ง'}</div>
            <div className="sub">
              {rfm.length ? `ค่าเริ่มต้นของกลุ่ม RFM: ${rfm.map((r) => `${r.segment} (${BRAND[r.brand]})`).join(', ')}` : 'ยังไม่ได้เป็นค่าเริ่มต้นของกลุ่ม RFM ใด'}
              {' · '}<Link href="/rfm">ดูกลุ่ม RFM</Link>
            </div>
          </div>
        ) : null}
        {err ? <div className="login-err">{err}</div> : null}
      </div>
      <div className="tpl-foot">
        <label className="switch">
          <input type="checkbox" id="tpl-active" checked={form.active} disabled={saving} onChange={(e) => set({ active: e.target.checked })} />
          <span />
          เปิดใช้งาน
        </label>
        <span className="tpl-foot-btns">
          <button type="button" className="btn" id="tpl-cancel" disabled={saving} onClick={onCancel}>ยกเลิก</button>
          <button className="btn primary" id="tpl-save" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึก template'}</button>
        </span>
      </div>
    </form>
  );
}
