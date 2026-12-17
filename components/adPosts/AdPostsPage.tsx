'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { POOL_DEBOUNCE_MS } from '@/components/campaigns/PoolPanel';
import { errorMessage } from '@/lib/api/errors';
import { rowsTotal } from '@/lib/api/map';
import { getAdPosts, saveProductSegment, setAdPost } from '@/lib/api/rpc';
import { AD_POSTS_PAGE, FIXTURE_NO_WRITE, PATHS } from '@/lib/constants';
import {
  AD_AMBIGUOUS, AD_POST_STATUS, categoryOptions, demoAdPosts, mapAdPost, postUrl, segmentLabel, segmentOptions, shortCategory,
  type AdPost, type AdPostStatusFilter, type ProductSegment,
} from '@/lib/domain/adPosts';
import { canNext, clampPage, keepTotal, pageRange } from '@/lib/domain/pool';
import { fmtDT } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useProductSegments } from './useProductSegments';

/**
 * /ad-posts (เมนู Tool → โพสต์โฆษณา แยกจากหน้าตั้งค่า) — ระบุสินค้า (หมวด › รุ่น) ของโพสต์โฆษณา (แผน 2 Task 4)
 * หัวหน้าแก้ได้ (เลือกในแถว → บันทึกทีละแถว) · เซลล์ดูอย่างเดียว · แคมเปญ/ชุดโฆษณาจาก fb_ads (DB จับคู่ตอนอ่าน — ชื่อซ้ำหลายแคมเปญ = "ระบุไม่ได้")
 */
export function AdPostsPage() {
  const { live, isAdmin, adPostsDemo } = useAppState();
  const { toast, toastError, once, handleAuthError } = useActions();
  const [segVersion, setSegVersion] = useState(0);
  const segments = useProductSegments(segVersion);
  const [status, setStatus] = useState<AdPostStatusFilter>('unset');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [qKey, setQKey] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ rows: AdPost[]; total: number | null; err: string }>({ rows: [], total: null, err: '' });
  const [loading, setLoading] = useState(false);
  /** ค่าที่เลือกแต่ยังไม่บันทึก: post_id → segment id ('' = ล้าง) */
  const [draft, setDraft] = useState<Map<string, string>>(new Map());
  const [saving, setSaving] = useState<string | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      setQKey(q.trim());
      setPage(0);
    }, POOL_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    getAdPosts({ status, category, q: qKey, offset: page * AD_POSTS_PAGE })
      .then((rows) => {
        if (!alive) return;
        if (clampPage(page, rows.length) !== page) {
          setPage((p) => (p === page ? clampPage(p, 0) : p));
          return;
        }
        setData((d) => ({ rows: rows.map(mapAdPost), total: keepTotal(rowsTotal(rows), rows.length, page, d.total), err: '' }));
      })
      .catch((e: unknown) => {
        if (alive && !handleAuthError(e)) setData({ rows: [], total: null, err: 'โหลดโพสต์โฆษณาไม่สำเร็จ: ' + errorMessage(e) });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [live, status, category, qKey, page, handleAuthError]);

  const demo = useMemo(
    () => (live ? null : demoAdPosts(adPostsDemo ?? [], { status, category, q: qKey, page })),
    [live, adPostsDemo, status, category, qKey, page],
  );
  const rows = demo ? demo.rows : data.rows;
  const total = demo ? demo.total : data.total;
  const busy = live && loading;
  const cats = categoryOptions(segments ?? []);

  function pick(f: () => void) {
    f();
    setPage(0);
  }

  async function onSave(p: AdPost) {
    const next = draft.get(p.postId);
    if (next === undefined) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once(`ad-post-${p.postId}`, async () => {
      setSaving(p.postId);
      try {
        await setAdPost(p.postId, next || null);
        const s = (segments ?? []).find((x) => x.id === next) ?? null;
        setData((d) => ({
          ...d,
          rows: d.rows.map((r) => (r.postId === p.postId ? {
            ...r, segmentId: s?.id ?? null, category: s?.category ?? null, model: s?.model ?? null, source: s ? 'manual' : null, aiNote: null,
          } : r)),
        }));
        setDraft((m) => {
          const n = new Map(m);
          n.delete(p.postId);
          return n;
        });
        setSegVersion((v) => v + 1); // จำนวนโพสต์ของแต่ละหมวด
        toast(s ? `บันทึกแล้ว · ${segmentLabel(s, true)}` : 'ล้างสินค้าของโพสต์แล้ว');
      } catch (e) {
        toastError(e);
      } finally {
        setSaving(null);
      }
    });
  }

  const emptyText = busy ? '' : data.err ? '' : status === 'unset' && !category && !qKey ? 'ทุกโพสต์ระบุสินค้าแล้ว' : 'ไม่พบโพสต์ตามตัวกรอง';

  return (
    <div className="ad-posts">
      <div className="toolbar">
        <label className="search wide" htmlFor="ap-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="ap-q" type="search" placeholder="ค้นชื่อโฆษณา / post id" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select id="ap-status" className="select" aria-label="สถานะการระบุสินค้า" value={status}
          onChange={(e) => pick(() => setStatus(e.target.value as AdPostStatusFilter))}>
          {AD_POST_STATUS.map((s) => <option key={s.value || 'all'} value={s.value}>{s.label}</option>)}
        </select>
        <select id="ap-category" className="select" aria-label="หมวดสินค้า" value={category} onChange={(e) => pick(() => setCategory(e.target.value))}>
          <option value="">ทุกหมวด</option>
          {cats.map((c) => <option key={c} value={c}>{shortCategory(c)}</option>)}
        </select>
        <span className="sub num" id="ap-count">{busy || total == null ? (busy ? 'กำลังโหลด…' : '') : `${total.toLocaleString('th-TH')} โพสต์`}</span>
      </div>
      {!isAdmin ? <p className="help">ดูได้อย่างเดียว — หัวหน้าเป็นผู้ระบุสินค้าของโพสต์</p> : null}
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap cards ap-cards">
        <table>
          <thead>
            <tr>
              <th>โพสต์โฆษณา</th>
              <th className="num">ห้อง</th>
              <th>เห็นล่าสุด</th>
              <th>สินค้า (หมวด › รุ่น)</th>
              <th>แคมเปญ / ชุดโฆษณา</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((p) => {
              const d = draft.get(p.postId);
              const value = d ?? p.segmentId ?? '';
              const changed = d !== undefined && d !== (p.segmentId ?? '');
              const camp = p.match === 'ambiguous' ? AD_AMBIGUOUS : p.campaign;
              return (
                <tr key={p.postId} data-post={p.postId}>
                  <td className="c-name">
                    <div className="ad-title" title={p.adTitle || undefined}>
                      <span aria-hidden="true">📣</span> {p.adTitle || 'ไม่มีชื่อโฆษณา'}
                    </div>
                    <a className="sub" href={postUrl(p.postId)} target="_blank" rel="noreferrer">post {p.postId}</a>
                  </td>
                  <td className="c-rooms num">{p.rooms.toLocaleString('th-TH')} ห้อง</td>
                  <td className="c-seen sub">{fmtDT(p.lastSeen)}</td>
                  <td className="c-seg">
                    {isAdmin ? (
                      <div className="ad-seg">
                        <select className="select" aria-label={`สินค้าของโพสต์ ${p.adTitle || p.postId}`} value={value} disabled={saving === p.postId || segments === null}
                          onChange={(e) => setDraft((m) => new Map(m).set(p.postId, e.target.value))}>
                          <option value="">— ยังไม่ระบุ —</option>
                          {segmentOptions(segments ?? [], p.segmentId).map((s) => (
                            <option key={s.id} value={s.id}>{segmentLabel(s, true)}{s.active ? '' : ' (ปิดใช้)'}</option>
                          ))}
                        </select>
                        <button className="btn sm primary" data-ap="save" disabled={!changed || saving === p.postId} onClick={() => void onSave(p)}>
                          {saving === p.postId ? 'กำลังบันทึก…' : 'บันทึก'}
                        </button>
                      </div>
                    ) : (
                      <span>{p.category ? segmentLabel(p, true) : <span className="sub">ยังไม่ระบุ</span>}</span>
                    )}
                    {p.source ? (
                      <div className="sub" title={p.aiNote ?? undefined}>
                        <span className={`tag src-${p.source}`}>{p.source === 'ai' ? 'AI' : 'กำหนดเอง'}</span>
                        {p.updatedByName ? ` ${p.updatedByName}` : ''}{p.updatedAt ? ` · ${fmtDT(p.updatedAt)}` : ''}
                      </div>
                    ) : null}
                  </td>
                  <td className="c-camp">
                    {camp ? <div className={`ad-camp ${p.match === 'ambiguous' ? 'sub' : ''}`} title={camp}>{camp}</div> : <span className="sub">ไม่พบใน Ads Manager</span>}
                    {p.adset ? <div className="sub ad-camp" title={p.adset}>{p.adset}</div> : null}
                  </td>
                </tr>
              );
            }) : emptyText ? (
              <tr><td colSpan={5} className="empty">{emptyText}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        <button className="btn sm" data-ap="prev" disabled={page === 0} onClick={() => setPage((x) => x - 1)}>← ก่อนหน้า</button>
        <span className="sub num">{pageRange(page, rows.length, total)}</span>
        <button className="btn sm" data-ap="next" disabled={!canNext(page, rows.length, total)} onClick={() => setPage((x) => x + 1)}>ถัดไป →</button>
      </div>
      <SegmentPanel segments={segments} onChanged={() => setSegVersion((v) => v + 1)} />
    </div>
  );
}

/** รายการหมวด › รุ่น: หัวหน้าเพิ่ม และกดชิปเพื่อปิด/เปิดใช้ (ปิดใช้ = เลือกใหม่ไม่ได้ แต่โพสต์เดิมคงค่า) */
function SegmentPanel({ segments, onChanged }: { segments: ProductSegment[] | null; onChanged: () => void }) {
  const { live, isAdmin } = useAppState();
  const { toast, toastError, once } = useActions();
  const [cat, setCat] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const cats = categoryOptions(segments ?? []);

  async function save(x: { id: string | null; category: string; model: string; active: boolean }, done: string) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('segment-save', async () => {
      setBusy(true);
      try {
        await saveProductSegment(x);
        onChanged();
        toast(done);
        if (!x.id) setModel('');
      } catch (e) {
        toastError(e);
      } finally {
        setBusy(false);
      }
    });
  }

  function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cat.trim()) return;
    void save({ id: null, category: cat, model, active: true }, `เพิ่ม ${segmentLabel({ category: cat, model }, true)} แล้ว`);
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="panel-h"><h2>รายการสินค้า (หมวด › รุ่น)</h2></div>
      <div className="panel-b">
        <p className="help">ไม่มีรุ่น = ทั้งหมวด · ตัวเลขในวงเล็บ = จำนวนโพสต์ {isAdmin ? '· กดชิปเพื่อปิด/เปิดใช้ (ปิดใช้แล้วโพสต์เดิมยังคงค่า)' : ''}</p>
        {segments === null ? <p className="help">กำลังโหลด…</p> : (
          <div className="seg-list" id="seg-list">
            {segments.map((s) => (
              <button key={s.id} type="button" className={`chip ${s.active ? '' : 'off'}`} data-seg={s.id} disabled={!isAdmin || busy}
                title={s.category} aria-pressed={s.active}
                onClick={() => void save({ id: s.id, category: s.category, model: s.model ?? '', active: !s.active }, s.active ? 'ปิดใช้แล้ว' : 'เปิดใช้แล้ว')}>
                {segmentLabel(s, true)} ({s.posts.toLocaleString('th-TH')})
              </button>
            ))}
          </div>
        )}
        {isAdmin ? (
          <form className="inline-form" onSubmit={onAdd}>
            <input className="input" id="seg-cat" list="seg-cats" placeholder="หมวด เช่น Pet Bed (ที่นอนสัตว์เลี้ยง)" aria-label="หมวด" value={cat}
              disabled={busy} onChange={(e) => setCat(e.target.value)} />
            <datalist id="seg-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
            <input className="input" id="seg-model" placeholder="รุ่น (ไม่ใส่ = ทั้งหมวด)" aria-label="รุ่น" value={model} disabled={busy}
              onChange={(e) => setModel(e.target.value)} />
            <button className="btn primary" id="seg-add" type="submit" disabled={busy || !cat.trim()}>เพิ่ม</button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
