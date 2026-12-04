'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { POOL_DEBOUNCE_MS } from '@/components/campaigns/PoolPanel';
import { CopyNameButton } from '@/components/leads/ContactBar';
import { ChIcon } from '@/components/ui/ChIcon';
import { FilterButton, FilterSheet } from '@/components/ui/FilterSheet';
import { errorMessage } from '@/lib/api/errors';
import { rowsTotal } from '@/lib/api/map';
import { getNewLeads } from '@/lib/api/rpc';
import { PAGE, PATHS } from '@/lib/constants';
import { pageBrand } from '@/lib/domain/brand';
import {
  demoNewLeads, emptyNewLeadsText, mapNewLead, newLeadsFiltered, ownerParam, ownerPickReps, WINDOW_CHIPS, windowLabel,
  type NewLead, type NewLeadCounts, type NewLeadWindowFilter,
} from '@/lib/domain/newLeads';
import { canNext, clampPage, keepTotal, pageRange } from '@/lib/domain/pool';
import { fmtDT } from '@/lib/format';
import { platLabel } from '@/lib/jst';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { useNewLeadCounts } from './useNewLeadCounts';

/**
 * แท็บ "ลูกค้าใหม่" ของ /mine — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order (dsales_new_leads_list)
 * - ชิป ทั้งหมด / เร่งด่วน / หลุดกรอบ + จำนวน (dsales_new_leads_counts) · ค้นชื่อ debounce 300 ms · 50 แถว/หน้า
 * - หัวหน้า: ตัวกรองเจ้าของ (ของฉัน / ทั้งทีม / ไม่มี tag / รายเซลล์) ในแผ่นตัวกรอง · โหมดดูในมุมมองเซลล์ = ของเซลล์คนนั้น
 * - ไม่มีปุ่มจอง: เจ้าของมาจาก tag Admin_* ใน JST (ไม่มี tag = ไปติด tag ใน JST)
 * - มือถือ: 1 ลีด = 1 การ์ด (.cards.nl-cards)
 * - shared = จำนวนที่ MineTabs โหลดไว้แล้ว (ตัวเลขบนแท็บ) ของ owner เริ่มต้น — owner เดียวกันใช้ชุดนั้น ไม่โหลดซ้ำ
 */
export function NewLeadsPanel({ shared }: { shared: { owner: string; counts: NewLeadCounts | null } }) {
  const { live, isAdmin, reps, meId, brand: scopeBrand, newLeadsDemo } = useAppState();
  const { forUser } = useActor();
  const { handleAuthError } = useActions();
  const b = pageBrand(scopeBrand);
  const [win, setWin] = useState<NewLeadWindowFilter>('');
  const [pick, setPick] = useState('');
  const [q, setQ] = useState('');
  const [qKey, setQKey] = useState('');
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState(false);
  const closeSheet = useCallback(() => setSheet(false), []);
  const owner = ownerParam({ isAdmin, forUser, pick });
  const [data, setData] = useState<{ rows: NewLead[]; total: number | null; err: string }>({ rows: [], total: null, err: '' });
  const [loading, setLoading] = useState(live);

  // เปลี่ยนแบรนด์ใหญ่ / เจ้าของ (รวมสลับ "ดูในมุมมองเซลล์" ในเมนูซ้าย) = กลับหน้าแรก (ปรับระหว่าง render จึงโหลดครั้งเดียว เหมือน BasePage)
  const scopeKey = `${b}|${owner}`;
  const [prevScope, setPrevScope] = useState(scopeKey);
  if (prevScope !== scopeKey) {
    setPrevScope(scopeKey);
    setPage(0);
  }

  useEffect(() => {
    if (q === qKey) return;
    const t = setTimeout(() => {
      setPage(0);
      setQKey(q);
    }, POOL_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, qKey]);

  // จำนวนบนชิป: ไม่ขึ้นกับชิป/คำค้นที่เลือก · owner เริ่มต้นใช้ชุดของ MineTabs
  const ownCounts = useNewLeadCounts(owner === shared.owner ? null : owner, b || null);
  const counts = owner === shared.owner ? shared.counts : ownCounts;

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    setData((d) => ({ ...d, err: '' }));
    getNewLeads({ owner, brand: b || null, window: win, search: qKey, offset: page * PAGE })
      .then((rows) => {
        if (alive && clampPage(page, rows.length) !== page) {
          setPage((p) => (p === page ? clampPage(p, 0) : p)); // หน้าเกินท้าย (รายการหดระหว่างดู) → ถอยหนึ่งหน้า (โหลดซ้ำเอง)
          return;
        }
        if (alive) setData((d) => ({ rows: rows.map(mapNewLead), total: keepTotal(rowsTotal(rows), rows.length, page, d.total), err: '' }));
      })
      .catch((e: unknown) => {
        // ไม่คงแถว/จำนวนของรอบก่อนไว้ใต้แถบ error
        if (alive && !handleAuthError(e)) setData({ rows: [], total: null, err: 'โหลดลูกค้าใหม่ไม่สำเร็จ: ' + errorMessage(e) });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [live, owner, b, win, qKey, page, handleAuthError]);

  const demo = useMemo(
    () => (live ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand: b || null, window: win, q: qKey, page })),
    [live, newLeadsDemo, owner, meId, b, win, qKey, page],
  );
  const rows = demo ? demo.rows : data.rows;
  const total = demo ? demo.total : data.total;
  const busy = !demo && loading;
  const failed = !demo && !!data.err;
  const filtered = newLeadsFiltered({ win, q: qKey, isAdmin, forUser, pick });
  const emptyText = emptyNewLeadsText({ busy, filtered, failed });
  const pickWin = (v: NewLeadWindowFilter) => {
    setWin((x) => (x === v ? '' : v));
    setPage(0);
  };

  const ownerField = isAdmin && !forUser ? (
    <div className="filter-fields">
      <select id="nl-owner" className="select" aria-label="เจ้าของ" value={pick} onChange={(e) => { setPick(e.target.value); setPage(0); }}>
        <option value="">ของฉัน</option>
        <option value="all">ทั้งทีม</option>
        <option value="none">ไม่มี tag</option>
        {ownerPickReps(reps, meId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </div>
  ) : null;

  return (
    <>
      <div className="toolbar">
        <label className="search wide has-filter" htmlFor="nl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="nl-q" type="search" placeholder="ค้นหาชื่อแชต" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {ownerField ? <FilterButton id="nl-filter-btn" count={pick ? 1 : 0} onClick={() => setSheet(true)} /> : null}
        {busy ? <span className="sub m-hide">กำลังโหลด…</span> : null}
      </div>
      <div className="toolbar">
        <div className="chip-row" id="nl-chips">
          {WINDOW_CHIPS.map((c) => {
            const n = counts ? counts[c.count] : null;
            const on = win === c.value;
            return (
              <button key={c.value || 'all'} type="button" className={`chip ${on ? 'active' : ''}`} data-win={c.value || 'all'} data-n={c.value ? (n ?? undefined) : undefined}
                aria-pressed={on} onClick={() => pickWin(c.value)}>
                <span className="lbl">{c.label}</span>{n !== null ? <span className="count num">{n.toLocaleString('th-TH')}</span> : null}
              </button>
            );
          })}
        </div>
        {sheet ? null : ownerField}
        <span className="sub num" id="nl-count">{busy || total == null ? '' : `${total.toLocaleString('th-TH')} คน`}</span>
      </div>
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap cards nl-cards">
        <table>
          <thead>
            <tr><th>ชื่อแชต</th><th>ช่องทาง</th><th>เวลาตอบ</th><th>มาจากโฆษณา</th><th>ข้อความล่าสุดของลูกค้า</th><th>tag</th></tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((l) => {
              const w = windowLabel(l);
              return (
                <tr key={l.msId} data-ms={l.msId}>
                  <td className="c-name">
                    <span className="name-line"><span className="cust-name">{l.name}</span>{l.chatName ? <CopyNameButton text={l.chatName} /> : null}</span>
                  </td>
                  <td className="c-ch"><span className="nl-ch"><ChIcon p={l.platform} size={16} /><span className="sub">{l.page || platLabel(l.platform)}</span></span></td>
                  <td className="c-win"><span className={`tag nl-win ${w.tone}`} data-win={l.win}>{w.text}</span></td>
                  <td className={l.adTitle ? 'c-ad' : 'c-ad m-off'}>{l.adTitle ? <span className="sub" title={l.postId ? `post ${l.postId}` : undefined}><span aria-hidden="true">📣</span> {l.adTitle}</span> : <span className="sub">—</span>}</td>
                  <td className="c-msg"><div className="nl-msg">{l.lastText || '—'}</div><div className="sub num">{fmtDT(l.lastAt)}</div></td>
                  <td className="c-tag">{l.ownerTag ? <span className="tag">{l.ownerTag}</span> : <span className="sub">ไม่มี tag</span>}</td>
                </tr>
              );
            }) : emptyText ? (
              <tr><td colSpan={6} className="empty">{emptyText}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        <button className="btn sm" data-nl="prev" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← ก่อนหน้า</button>
        <span className="sub num">{pageRange(page, rows.length, total)}</span>
        <button className="btn sm" data-nl="next" disabled={!canNext(page, rows.length, total)} onClick={() => setPage((p) => p + 1)}>ถัดไป →</button>
      </div>
      {sheet && ownerField ? (
        <FilterSheet onClose={closeSheet} onClear={() => { setPick(''); setPage(0); }} canClear={!!pick}
          doneText={busy || total == null ? 'ดูผลลัพธ์' : `ดูลูกค้า ${total.toLocaleString('th-TH')} คน`}>
          {ownerField}
        </FilterSheet>
      ) : null}
    </>
  );
}
