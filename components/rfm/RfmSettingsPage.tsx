'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TopbarActions } from '@/components/shell/TopbarActions';
import { rfmConfigJson } from '@/lib/api/map';
import { getTemplates, previewRfmConfig } from '@/lib/api/rpc';
import type { RfmPreviewRow, Template } from '@/lib/api/types';
import { rfmRuleText, rfmSlug, type RfmSeg } from '@/lib/domain/rfm';
import { rfmGrid } from '@/lib/domain/rfmGrid';
import {
  RFM_TEXT_MAX, RFM_TONE_MAX, demoRfmPoints, parseBound, rfmChangedKeys, rfmConfigErrors, rfmPreviewLocal, rfmPreviewView, rfmTextLength,
} from '@/lib/domain/rfmSettings';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { RfmMap } from './RfmMap';
import { RfmSaveModal } from './RfmSaveModal';
import { useLeaveGuard } from './useLeaveGuard';

type Bound = 'fMin' | 'fMax' | 'rMin' | 'rMax';
const BOUNDS: ReadonlyArray<[Bound, string]> = [['fMin', 'F ตั้งแต่'], ['fMax', 'F ถึง'], ['rMin', 'R ตั้งแต่'], ['rMax', 'R ถึง']];
const num = (n: number): string => n.toLocaleString('th-TH');
const boundText = (n: number | null): string => (n === null || Number.isNaN(n) ? '' : String(n));

/**
 * หน้าตั้งค่า RFM (หัวหน้า, spec 2026-11-26 ข้อ 5.4): แก้ช่วง F/R + Action Context ของ 10 กลุ่ม → ดูผลก่อนบันทึก → บันทึกและคำนวณใหม่
 * ลำดับกติกาและกลุ่ม Lost (รับที่เหลือ) แก้ไม่ได้ · โหมด fixture: แก้/ดูผลในหน่วยความจำ บันทึก = toast
 */
export function RfmSettingsPage() {
  const { live, rfmConfig, customers, today, outreachDemo } = useAppState();
  const { openModal, toastError, once } = useActions();
  const [draft, setDraft] = useState<RfmSeg[]>(() => rfmConfig.map((s) => ({ ...s })));
  const [sel, setSel] = useState<string>(rfmConfig[0]?.key ?? '');
  const [templates, setTemplates] = useState<Template[] | null>(live ? null : (outreachDemo?.templates ?? []));
  const [nowRows, setNowRows] = useState<RfmPreviewRow[] | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<{ rows: RfmPreviewRow[]; forDraft: string } | null>(null);

  // บันทึกแล้ว (state.rfmConfig เปลี่ยน) = เริ่มจากค่าใหม่ ล้างผลก่อนบันทึก และนับ "ลูกค้าตอนนี้" ใหม่
  useEffect(() => {
    setDraft(rfmConfig.map((s) => ({ ...s })));
    setPreview(null);
    setNowRows(null);
  }, [rfmConfig]);

  const points = useMemo(() => (live ? [] : demoRfmPoints(customers, today)), [live, customers, today]);

  useEffect(() => {
    if (nowRows) return;
    if (!live) {
      setNowRows(rfmPreviewLocal(points, rfmConfig, rfmConfig));
      return;
    }
    let alive = true;
    previewRfmConfig(rfmConfigJson(rfmConfig)).then((rows) => alive && setNowRows(rows || []), (e: unknown) => alive && toastError(e));
    return () => {
      alive = false;
    };
  }, [live, nowRows, points, rfmConfig, toastError]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getTemplates(null).then((t) => alive && setTemplates(t || []), (e: unknown) => alive && toastError(e));
    return () => {
      alive = false;
    };
  }, [live, toastError]);

  const errors = useMemo(() => rfmConfigErrors(draft, templates), [draft, templates]);
  const hasErr = Object.keys(errors).length > 0;
  // ช่วง F/R ผิด = ผังแผนที่สร้างไม่ได้ (ข้อความ/template ผิดไม่กระทบผัง)
  const rangeErr = Object.values(errors).some((m) => m.startsWith('F ') || m.startsWith('R '));
  const changed = useMemo(() => rfmChangedKeys(draft, rfmConfig), [draft, rfmConfig]);
  const dirty = changed.length > 0;
  useLeaveGuard(dirty);

  const draftKey = JSON.stringify(draft);
  const view = preview ? rfmPreviewView(preview.rows, draft) : null;
  const stale = !!preview && preview.forDraft !== draftKey;
  const moving = view && !stale ? view.reduce((a, r) => a + Math.max(r.delta, 0), 0) : null;
  const nowCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of nowRows ?? []) m[r.segment] = Number(r.n_now);
    return m;
  }, [nowRows]);
  const grid = useMemo(() => (rangeErr ? null : rfmGrid(draft)), [draft, rangeErr]);
  const afterCount = useMemo(() => (view ? Object.fromEntries(view.map((r) => [r.key, r.after])) : null), [view]);
  const cur = draft.find((s) => s.key === sel) ?? null;

  const patch = (key: string, p: Partial<RfmSeg>) => setDraft((d) => d.map((s) => (s.key === key ? { ...s, ...p } : s)));
  const patchBound = (key: string, b: Bound, v: number | null) => {
    const p: Partial<RfmSeg> = {};
    p[b] = v;
    patch(key, p);
  };
  const pick = (key: string) => {
    setSel(key);
    document.getElementById('rfm-guide')?.scrollIntoView({ block: 'nearest' });
  };

  function onPreview() {
    if (hasErr) return;
    if (!live) {
      setPreview({ rows: rfmPreviewLocal(points, rfmConfig, draft), forDraft: draftKey });
      return;
    }
    void once('rfm-preview', async () => {
      setPreviewing(true);
      try {
        const rows = await previewRfmConfig(rfmConfigJson(draft));
        setPreview({ rows: rows || [], forDraft: draftKey });
        setNowRows(rows || []); // n_now = จำนวนปัจจุบัน (โหลดครั้งแรกไม่สำเร็จก็กู้ได้)
      } catch (e) {
        toastError(e);
      } finally {
        setPreviewing(false);
      }
    });
  }

  const tplOptions = (brand: 'bebeplay' | 'hosttail', value: string | null) =>
    (templates ?? []).filter((t) => t.brand === brand && (t.active || t.id === value));

  return (
    <>
      <TopbarActions>
        <Link className="btn" href="/rfm" id="rfm-back"><span className="lbl-long">← กลับหน้ากลุ่ม RFM</span><span className="lbl-short">← กลับ</span></Link>
      </TopbarActions>

      <section className="card rfm-card" id="rfm-rules">
        <div className="rfm-head">
          <h2>เกณฑ์ของแต่ละกลุ่ม</h2>
          <span className="sub">เช็กจากบนลงล่าง ข้อแรกที่ตรง = กลุ่มนั้น · ช่อง &quot;ถึง&quot; ว่าง = ไม่จำกัด · F = จำนวนครั้งที่ซื้อ · R = วันนับจากซื้อล่าสุด</span>
        </div>
        <div className="table-wrap">
          <table className="rfm-rules">
            <thead>
              <tr>
                <th>ลำดับ</th><th>กลุ่ม</th>
                {BOUNDS.map(([, label]) => <th key={label}>{label}</th>)}
                <th className="num">ลูกค้าตอนนี้</th><th aria-label="แนวทาง" />
              </tr>
            </thead>
            <tbody>
              {draft.map((s) => (
                <RuleRow
                  key={s.key} s={s} on={s.key === sel} err={errors[s.key] ?? ''} now={nowRows ? (nowCount[s.key] ?? 0) : null}
                  changed={changed.includes(s.key)} onBound={(b, v) => patchBound(s.key, b, v)} onPick={() => pick(s.key)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="rfm-settings-grid">
        {cur ? (
          <section className="card rfm-card" id="rfm-guide" data-seg={cur.key}>
            <div className="rfm-title">
              <h2><span className={`rfm-dot rfm-seg-${rfmSlug(cur.key)}`} aria-hidden="true" />แนวทางของกลุ่ม {cur.key}</h2>
            </div>
            <div className="sub">{hasErr && errors[cur.key] ? errors[cur.key] : rfmRuleText(cur)}</div>
            <div className="field">
              <label htmlFor="rfm-tone">แนวทางทัก (สั้น ๆ)</label>
              <input className="input" id="rfm-tone" value={cur.tone} onChange={(e) => patch(cur.key, { tone: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.tone)}/{RFM_TONE_MAX}</span>
            </div>
            <div className="field">
              <label htmlFor="rfm-behavior">พฤติกรรมลูกค้า</label>
              <textarea className="textarea" id="rfm-behavior" value={cur.behavior} onChange={(e) => patch(cur.key, { behavior: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.behavior)}/{RFM_TEXT_MAX}</span>
            </div>
            <div className="field">
              <label htmlFor="rfm-action-text">แคมเปญแนะนำ</label>
              <textarea className="textarea" id="rfm-action-text" value={cur.action} onChange={(e) => patch(cur.key, { action: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.action)}/{RFM_TEXT_MAX}</span>
            </div>
            <div className="rfm-tpl-row">
              {(['bebeplay', 'hosttail'] as const).map((brand) => {
                const value = brand === 'bebeplay' ? cur.templateBebeplay : cur.templateHosttail;
                const setTpl = (id: string | null) => patch(cur.key, brand === 'bebeplay' ? { templateBebeplay: id } : { templateHosttail: id });
                return (
                  <div className="field" key={brand}>
                    <label htmlFor={`rfm-tpl-${brand}`}>template เริ่มต้น {brand === 'bebeplay' ? 'Bebeplay' : 'Hosttail'}</label>
                    <select className="select" id={`rfm-tpl-${brand}`} value={value ?? ''} disabled={!templates}
                      onChange={(e) => setTpl(e.target.value || null)}>
                      <option value="">ไม่กำหนด</option>
                      {tplOptions(brand, value).map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? '' : ' (ปิดใช้งาน)'}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
            <label className="switch">
              <input type="checkbox" id="rfm-no-outreach" checked={cur.noOutreach} onChange={(e) => patch(cur.key, { noOutreach: e.target.checked })} />
              <span></span>ไม่ส่งข้อความเป็นชุดให้กลุ่มนี้
            </label>
            <p className="help">template เริ่มต้นและ &quot;ไม่ส่งข้อความเป็นชุด&quot; ยังไม่มีผลกับหน้าส่งข้อความ — จะใช้งานได้ในการอัปเดตถัดไป</p>
          </section>
        ) : null}

        <section className="card rfm-card" id="rfm-preview">
          <div className="rfm-head">
            <h2>ผลก่อนบันทึก</h2>
            <span className="sub">ลูกค้าทั้งทีม ทุกแบรนด์ ที่มีกลุ่ม</span>
          </div>
          <div aria-live="polite">
          {!view ? (
            <div className="sub">แก้เกณฑ์แล้วกด &quot;ดูผลก่อนบันทึก&quot; เพื่อดูว่าลูกค้าแต่ละกลุ่มจะเปลี่ยนเท่าไร</div>
          ) : (
            <>
              {stale ? <div className="rfm-warn" id="rfm-preview-stale">เกณฑ์เปลี่ยนหลังดูผล กด &quot;ดูผลก่อนบันทึก&quot; อีกครั้ง</div> : null}
              <div className="table-wrap">
                <table className="rfm-preview-table">
                  <thead><tr><th>กลุ่ม</th><th className="num">ตอนนี้</th><th className="num">หลังแก้</th><th className="num">เปลี่ยน</th></tr></thead>
                  <tbody>
                    {view.map((r) => (
                      <tr key={r.key} data-seg={r.key} className={r.delta ? 'changed' : ''}>
                        <td><span className={`rfm-dot rfm-seg-${rfmSlug(r.key)}`} aria-hidden="true" />{r.key}</td>
                        <td className="num">{num(r.now)}</td>
                        <td className="num">{num(r.after)}</td>
                        <td className={`num rfm-delta${r.delta > 0 ? ' up' : r.delta < 0 ? ' down' : ''}`}>{r.delta > 0 ? '+' : ''}{num(r.delta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          </div>
          {grid ? (
            <>
              <div className="sub">แผนที่ตามเกณฑ์ที่แก้ (แตะกลุ่มเพื่อแก้แนวทาง)</div>
              <RfmMap grid={grid} counts={afterCount} selected={sel} onSelect={pick} />
            </>
          ) : null}
        </section>
      </div>

      <div className="rfm-save-bar">
        <span className="sub" id="rfm-dirty" role="status">{dirty ? `แก้แล้ว ${changed.length} กลุ่ม ยังไม่บันทึก` : 'ยังไม่มีการแก้'}</span>
        <button className="btn" id="rfm-reset" disabled={!dirty} onClick={() => { setDraft(rfmConfig.map((s) => ({ ...s }))); setPreview(null); }}>
          ยกเลิกการแก้
        </button>
        <button className="btn" id="rfm-preview-btn" disabled={hasErr || previewing} onClick={onPreview}>{previewing ? 'กำลังคำนวณ…' : 'ดูผลก่อนบันทึก'}</button>
        <button
          className="btn primary" id="rfm-save" disabled={!dirty || hasErr}
          onClick={() => openModal(<RfmSaveModal draft={draft} changed={changed} moving={moving} />, 'sm')}
        >
          <span className="lbl-long">บันทึกและคำนวณใหม่</span><span className="lbl-short">บันทึก</span>
        </button>
      </div>
    </>
  );
}

function RuleRow({ s, on, err, now, changed, onBound, onPick }: {
  s: RfmSeg; on: boolean; err: string; now: number | null; changed: boolean; onBound: (b: Bound, v: number | null) => void; onPick: () => void;
}) {
  const rangeErr = err.startsWith('F ') || err.startsWith('R ');
  return (
    <>
      <tr data-seg={s.key} className={`${on ? 'on' : ''}${changed ? ' changed' : ''}`}>
        <td className="num">{s.sort}</td>
        <td><span className={`rfm-dot rfm-seg-${rfmSlug(s.key)}`} aria-hidden="true" />{s.key}</td>
        {s.fallback ? (
          <td colSpan={4} className="sub">ลูกค้าที่เหลือทั้งหมด</td>
        ) : (
          BOUNDS.map(([b, label]) => (
            <td key={b}>
              <input
                className="input" type="number" inputMode="numeric" min={b === 'fMin' ? 1 : 0} step={1} data-k={b}
                aria-label={`${s.key} ${label}`} aria-invalid={rangeErr} aria-describedby={rangeErr ? `rfm-err-${rfmSlug(s.key)}` : undefined} placeholder={b === 'fMax' || b === 'rMax' ? 'ไม่จำกัด' : ''}
                value={boundText(s[b])} onChange={(e) => onBound(b, e.target.validity.badInput ? Number.NaN : parseBound(e.target.value))}
              />
            </td>
          ))
        )}
        <td className="num">{now === null ? '…' : num(now)}</td>
        <td><button type="button" className="btn sm" data-guide aria-label={`แนวทางของกลุ่ม ${s.key}`} aria-pressed={on} onClick={onPick}>แนวทาง</button></td>
      </tr>
      {err ? <tr className="rfm-err-row"><td colSpan={8} className="rfm-err" id={`rfm-err-${rfmSlug(s.key)}`} data-err={s.key}>{s.key}: {err}</td></tr> : null}
    </>
  );
}
