'use client';

import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { getTemplateUsage, getTemplates, saveTemplate } from '@/lib/api/rpc';
import type { Template, TemplateKind, TemplateUsage } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE } from '@/lib/constants';
import { pageBrand } from '@/lib/domain/brand';
import { upsertTemplate } from '@/lib/domain/outreach';
import {
  brandCounts, defaultFilter, emptyForm, filterTemplates, formDirty, formOf, KIND_LABEL, kindCounts, kindOf, KINDS, validateTemplateForm, type BrandScope, type TemplateFilter, type TplForm,
} from '@/lib/domain/templates';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { TemplateEditor } from './TemplateEditor';
import { TemplateList } from './TemplateList';

type Pending = { kind: 'open'; id: string } | { kind: 'new' };
const SCOPES: ReadonlyArray<BrandScope> = ['all', 'bebeplay', 'hosttail'];

/**
 * หน้า Template ข้อความ (spec 2026-12-14 ข้อ 4) — หัวหน้าเท่านั้น
 * โหลด dsales_templates_list(null) (หัวหน้าเห็นที่ปิดใช้ด้วย) + dsales_template_usage ครั้งเดียวตอนเข้า · บันทึกแล้วแทนแถวเดิมในรายการ
 */
export function TemplatesPage() {
  const { live, outreachDemo, brand: scope } = useAppState();
  const { toast, toastError, once, handleAuthError } = useActions();
  const [liveList, setLiveList] = useState<Template[] | null>(null);
  const [liveUsage, setLiveUsage] = useState<TemplateUsage[]>([]);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<TemplateFilter>(() => defaultFilter(pageBrand(scope) || 'all'));
  // แบรนด์ใหญ่ใน topbar เปลี่ยน → รายการตามไปด้วย (ปรับระหว่าง render เหมือนการ์ดเดิม)
  const [followed, setFollowed] = useState(scope);
  if (followed !== scope) {
    setFollowed(scope);
    setFilter((f) => ({ ...f, brand: pageBrand(scope) || 'all' }));
  }
  const [base, setBase] = useState<TplForm>(() => emptyForm(pageBrand(scope) || 'bebeplay'));
  const [form, setForm] = useState<TplForm>(base);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  // แท็บ Template ข้อความ / Template โปรโมชั่น — ล็อกอินจริงเท่านั้น (โหมด fixture ไม่มี kind และ e2e เทียบภาพหน้าเดิม)
  const [kind, setKind] = useState<TemplateKind>('message');
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getTemplates(null).then(
      (l) => {
        if (alive) setLiveList(l || []);
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('โหลด template ไม่สำเร็จ: ' + errorMessage(e));
        setLiveList([]);
      },
    );
    // จำนวนชุดที่ใช้ส่ง: โหลดไม่ได้ = ไม่แสดงตัวเลข (หน้ายังใช้งานได้)
    getTemplateUsage().then(
      (u) => {
        if (alive) setLiveUsage(u || []);
      },
      (e: unknown) => {
        if (alive) handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  const all = useMemo(() => (live ? liveList : outreachDemo?.templates ?? []), [live, liveList, outreachDemo]);
  const usage = useMemo(() => (live ? liveUsage : outreachDemo?.usage ?? []), [live, liveUsage, outreachDemo]);
  const inKind = useMemo(() => (live ? (all ?? []).filter((t) => kindOf(t) === kind) : all ?? []), [all, kind, live]);
  const list = useMemo(() => filterTemplates(all ?? [], live ? { ...filter, kind } : filter), [all, filter, kind, live]);
  const counts = useMemo(() => brandCounts(inKind), [inKind]);
  const kinds = useMemo(() => kindCounts(all ?? []), [all]);

  function apply(p: Pending) {
    const t = p.kind === 'open' ? (all ?? []).find((x) => x.id === p.id) : undefined;
    const next = t ? formOf(t) : emptyForm(filter.brand === 'all' ? form.brand : filter.brand, live ? kind : 'message');
    setBase(next);
    setForm(next);
    setFormErr('');
    setPending(null);
    setOpen(true);
  }
  function request(p: Pending) {
    if (formDirty(form, base)) {
      setPending(p);
      setOpen(true);
      return;
    }
    apply(p);
  }
  function onCancel() {
    setForm(base);
    setFormErr('');
    setPending(null);
    setOpen(false);
  }

  async function onSave() {
    const v = validateTemplateForm(form);
    setFormErr(v ?? '');
    if (v) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('template-save', async () => {
      setSaving(true);
      try {
        const t = await saveTemplate(form);
        setLiveList((l) => upsertTemplate(l ?? [], t));
        const next = formOf(t);
        setBase(next);
        setForm(next);
        setPending(null);
        toast(form.id ? 'บันทึก template แล้ว' : form.kind === 'promo' ? 'สร้าง template โปรโมชั่นแล้ว · AI จะใช้เสนอลูกค้าทันที' : 'สร้าง template แล้ว');
      } catch (e) {
        toastError(e);
      } finally {
        setSaving(false);
      }
    });
  }

  return (
    <div className={`tpl-page${open ? ' editing' : ''}`} id="tpl-page">
      {live ? (
        <>
          <div className="seg tpl-kinds" id="tpl-kind" role="tablist" aria-label="ชนิด template">
            {KINDS.map((k) => (
              <button key={k} type="button" role="tab" data-tpl-kind={k} aria-selected={kind === k} className={kind === k ? 'active' : ''} onClick={() => { if (k !== kind && !formDirty(form, base)) { setKind(k); setOpen(false); } else if (k !== kind) { toast('บันทึกหรือยกเลิกการแก้ไขก่อนเปลี่ยนแท็บ'); } }}>
                {KIND_LABEL[k]} <span className="count">{kinds[k]}</span>
              </button>
            ))}
          </div>
          {kind === 'promo' ? <p className="help" id="tpl-promo-help">โปรโมชั่นที่เปิดใช้ในแท็บนี้ AI จะนำไปเสนอลูกค้าในข้อความที่ร่าง และเลียนสำนวนของข้อความ · เขียนเงื่อนไขให้ครบ (ส่วนลด ยอดขั้นต่ำ ระยะเวลา) · ปิดใช้เมื่อโปรหมดอายุ</p> : null}
        </>
      ) : null}
      <div className="tpl-head">
        <div className="seg" id="tpl-scope" role="group" aria-label="แบรนด์">
          {SCOPES.map((b) => (
            <button key={b} type="button" data-tpl-scope={b} className={filter.brand === b ? 'active' : ''} aria-pressed={filter.brand === b} onClick={() => setFilter((f) => ({ ...f, brand: b }))}>
              {b === 'all' ? 'ทั้งหมด' : BRAND[b]} <span className="count">{counts[b]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn primary" id="tpl-new" onClick={() => request({ kind: 'new' })}>{live && kind === 'promo' ? '+ สร้างโปรโมชั่น' : '+ สร้าง template'}</button>
      </div>
      {err ? <div className="login-err">{err}</div> : null}
      <div className="tpl-grid">
        <TemplateList all={all} list={list} filter={filter} onFilter={setFilter} usage={usage} selected={form.id} onOpen={(id) => request({ kind: 'open', id })} />
        <div className="tpl-sheet-bg" aria-hidden="true" onClick={onCancel} />
        <TemplateEditor
          form={form} onChange={setForm} usage={usage} pending={!!pending}
          onDiscard={() => { if (pending) apply(pending); }} onKeep={() => setPending(null)}
          err={formErr} saving={saving} onSave={() => void onSave()} onCancel={onCancel}
        />
      </div>
    </div>
  );
}
