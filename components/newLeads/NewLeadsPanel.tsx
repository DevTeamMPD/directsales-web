'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useProductSegments } from '@/components/adPosts/useProductSegments';
import { POOL_DEBOUNCE_MS } from '@/components/campaigns/PoolPanel';
import { SelectionBar } from '@/components/campaigns/SelectionBar';
import { useOutreachMax } from '@/components/campaigns/useOutreachMax';
import { CopyNameButton } from '@/components/leads/ContactBar';
import { ChIcon } from '@/components/ui/ChIcon';
import { FilterButton, FilterSheet } from '@/components/ui/FilterSheet';
import { DueTag, StatusBadge } from '@/components/ui/StatusBadge';
import { errorMessage } from '@/lib/api/errors';
import { rowsTotal } from '@/lib/api/map';
import { getNewLeads } from '@/lib/api/rpc';
import { PAGE, PATHS } from '@/lib/constants';
import { AD_AMBIGUOUS, categoryOptions, segmentLabel, shortCategory } from '@/lib/domain/adPosts';
import { pageBrand } from '@/lib/domain/brand';
import { lastContactText, nlPageCheck, nlSetPage, nlToggle } from '@/lib/domain/newLeadFollow';
import {
  demoNewLeads, emptyNewLeadsText, FOLLOW_CHIPS, mapNewLead, newLeadsFiltered, newLeadsSheetCount, ownerParam, ownerPickReps, STAGE_OPTIONS,
  STAGE_WORD, stageDetail, WINDOW_CHIPS, windowLabel,
  type NewLead, type NewLeadCounts, type NewLeadFollowFilter, type NewLeadStageFilter, type NewLeadWindowFilter,
} from '@/lib/domain/newLeads';
import { selectionBar } from '@/lib/domain/outreach';
import { canNext, clampPage, keepTotal, pageRange } from '@/lib/domain/pool';
import { fmtDT } from '@/lib/format';
import { platLabel } from '@/lib/jst';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { NewLeadHistoryModal } from './NewLeadHistoryModal';
import { NewLeadLogModal } from './NewLeadLogModal';
import { NewLeadSendModal } from './NewLeadSendModal';
import { useNewLeadCounts } from './useNewLeadCounts';

/** ของที่ MineTabs ถือไว้: owner เริ่มต้น + จำนวนของ owner นั้น + version (เพิ่มหลังบันทึก/ส่ง = โหลดใหม่) */
export interface NewLeadsShared { owner: string; counts: NewLeadCounts | null; version: number; bump: () => void }

/**
 * แท็บ "ลูกค้าใหม่" ของ /mine — ห้องแชตที่ลูกค้าทักมาใน 30 วันแต่ยังไม่มี order (dsales_new_leads_list)
 * - ชิป ทั้งหมด / เร่งด่วน / หลุดกรอบ + จำนวน (dsales_new_leads_counts) · ค้นชื่อ debounce 300 ms · 50 แถว/หน้า
 * - สถานะดีล (tag hot_/warm_/cold_ ใน JST — ไม่ใช่กลุ่ม RFM): ป้ายในแถว · ชิป "Hot N" กับช่องเลือกสถานะดีลใช้ state เดียวกัน
 *   (กดชิป = Hot ↔ ทั้งหมด, เลือก Warm/Cold/ยังไม่มีสถานะ ในช่องเลือกแล้วชิปไม่กด) และกรองร่วมกับชิปเวลาตอบ (AND)
 * - การติดตาม (spec 2026-12-04-new-leads-follow-up): คอลัมน์สถานะติดตาม + วันนัด + "รอส่ง" + ติดต่อล่าสุด · ปุ่ม บันทึก / ส่งข้อความ
 *   · คลิกแถว (นอกปุ่ม/ช่องเลือก) = ประวัติ · ชิป ยังไม่ได้ตาม N / นัดวันนี้ N / ไม่สนใจ/ติดต่อไม่ได้ (AND กับชิปอื่น)
 *   · ช่องเลือก + SelectionBar → ส่งเป็นชุด (สูงสุดตาม outreach_max_batch) · ไม่เข้า Direct Sale / ไม่นับค่าคอม
 * - มือถือ: ช่องเลือกสถานะดีล (+ ตัวกรองเจ้าของของหัวหน้า: ของฉัน / ทั้งทีม / ไม่มี tag / รายเซลล์) อยู่ในแผ่นตัวกรอง
 *   โหมดดูในมุมมองเซลล์ = ของเซลล์คนนั้น (ไม่มีตัวกรองเจ้าของ) · 1 ลีด = 1 การ์ด (.cards.nl-cards) ปุ่มอยู่ท้ายการ์ด
 * - ไม่มีปุ่มจอง: เจ้าของมาจาก tag Admin_* ใน JST (ไม่มี tag = ไปติด tag ใน JST)
 * - shared = จำนวนที่ MineTabs โหลดไว้แล้ว (ตัวเลขบนแท็บ) ของ owner เริ่มต้น — owner เดียวกันใช้ชุดนั้น ไม่โหลดซ้ำ
 */
export function NewLeadsPanel({ shared }: { shared: NewLeadsShared }) {
  const { live, isAdmin, reps, meId, today, brand: scopeBrand, newLeadsDemo } = useAppState();
  const { forUser } = useActor();
  const { handleAuthError, openModal } = useActions();
  const { version, bump } = shared;
  const b = pageBrand(scopeBrand);
  const [win, setWin] = useState<NewLeadWindowFilter>('');
  const [stage, setStage] = useState<NewLeadStageFilter>('');
  const [follow, setFollow] = useState<NewLeadFollowFilter>('');
  const [category, setCategory] = useState('');
  const [pick, setPick] = useState('');
  const [q, setQ] = useState('');
  const [qKey, setQKey] = useState('');
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [sel, setSel] = useState<Map<string, NewLead>>(() => new Map());
  const headBox = useRef<HTMLInputElement>(null);
  const max = useOutreachMax(sel.size > 0);
  const closeSheet = useCallback(() => setSheet(false), []);
  const owner = ownerParam({ isAdmin, forUser, pick });
  const [data, setData] = useState<{ rows: NewLead[]; total: number | null; err: string }>({ rows: [], total: null, err: '' });
  const [loading, setLoading] = useState(live);

  // เปลี่ยนแบรนด์ใหญ่ / เจ้าของ (รวมสลับ "ดูในมุมมองเซลล์" ในเมนูซ้าย) = กลับหน้าแรก + ล้างที่เลือก (ปรับระหว่าง render จึงโหลดครั้งเดียว)
  const scopeKey = `${b}|${owner}`;
  const [prevScope, setPrevScope] = useState(scopeKey);
  if (prevScope !== scopeKey) {
    setPrevScope(scopeKey);
    setPage(0);
    setSel(new Map());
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
  const ownCounts = useNewLeadCounts(owner === shared.owner ? null : owner, b || null, version);
  const counts = owner === shared.owner ? shared.counts : ownCounts;

  useEffect(() => {
    if (!live) return;
    let alive = true;
    setLoading(true);
    setData((d) => ({ ...d, err: '' }));
    getNewLeads({ owner, brand: b || null, window: win, stage, follow, category, search: qKey, offset: page * PAGE })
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
  }, [live, owner, b, win, stage, follow, category, qKey, page, version, handleAuthError]);

  const demo = useMemo(
    () => (live ? null : demoNewLeads(newLeadsDemo ?? [], { owner, meId, brand: b || null, window: win, stage, follow, category, today, q: qKey, page })),
    [live, newLeadsDemo, owner, meId, b, win, stage, follow, category, today, qKey, page],
  );
  const rows = demo ? demo.rows : data.rows;
  const total = demo ? demo.total : data.total;
  const busy = !demo && loading;
  const failed = !demo && !!data.err;
  const filtered = newLeadsFiltered({ win, stage, follow, category, q: qKey, isAdmin, forUser, pick });
  const sheetCount = newLeadsSheetCount({ stage, category, isAdmin, forUser, pick });
  const segments = useProductSegments();
  const categories = categoryOptions(segments ?? []);
  const emptyText = emptyNewLeadsText({ busy, filtered, failed });
  const pageState = nlPageCheck(sel, rows);
  const bar = selectionBar(sel.size, max, 'ห้อง');
  useEffect(() => {
    if (headBox.current) headBox.current.indeterminate = pageState === 'some';
  }, [pageState]);
  const pickWin = (v: NewLeadWindowFilter) => {
    setWin((x) => (x === v ? '' : v));
    setPage(0);
  };
  const pickStage = (v: NewLeadStageFilter) => {
    setStage(v);
    setPage(0);
  };
  const pickFollow = (v: NewLeadFollowFilter) => {
    setFollow((x) => (x === v ? '' : v));
    setPage(0);
  };
  const hotN = counts ? counts.hot : null;
  const hotOn = stage === 'hot';

  const openLog = (l: NewLead) => openModal(<NewLeadLogModal lead={l} type="chat" onDone={bump} />, 'sm');
  const openHistory = (l: NewLead) => openModal(<NewLeadHistoryModal lead={l} onLog={() => openLog(l)} />, 'sm');
  const openSend = (leads: NewLead[]) => openModal(<NewLeadSendModal leads={leads} onSent={() => { setSel(new Map()); bump(); }} />);
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, l: NewLead) => {
    if ((e.target as HTMLElement).closest('button, a, input, label, select, summary, .sel-col, .c-act')) return;
    openHistory(l);
  };

  const filterFields = (
    <div className="filter-fields">
      <select id="nl-stage" className="select" aria-label="สถานะดีล" value={stage} onChange={(e) => pickStage(e.target.value as NewLeadStageFilter)}>
        {STAGE_OPTIONS.map((o) => <option key={o.value || 'all'} value={o.value}>{`สถานะดีล: ${o.label}`}</option>)}
      </select>
      <select id="nl-category" className="select" aria-label="สินค้าที่สนใจ (จากโฆษณา)" value={category}
        onChange={(e) => { setCategory(e.target.value); setPage(0); }}>
        <option value="">สินค้า: ทั้งหมด</option>
        {categories.map((c) => <option key={c} value={c}>{`สินค้า: ${shortCategory(c)}`}</option>)}
        <option value="none">สินค้า: ยังไม่ระบุ</option>
      </select>
      {isAdmin && !forUser ? (
        <select id="nl-owner" className="select" aria-label="เจ้าของ" value={pick} onChange={(e) => { setPick(e.target.value); setPage(0); }}>
          <option value="">ของฉัน</option>
          <option value="all">ทั้งทีม</option>
          <option value="none">ไม่มี tag</option>
          {ownerPickReps(reps, meId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      ) : null}
    </div>
  );

  return (
    <>
      <div className="toolbar">
        <label className="search wide has-filter" htmlFor="nl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="nl-q" type="search" placeholder="ค้นหาชื่อแชต" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <FilterButton id="nl-filter-btn" count={sheetCount} onClick={() => setSheet(true)} />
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
          <button type="button" className={`chip stage-chip ${hotOn ? 'active' : ''}`} data-stage="hot" data-n={hotN ?? undefined} aria-pressed={hotOn}
            title="สถานะดีล Hot (tag hot_ ใน JST)" onClick={() => pickStage(hotOn ? '' : 'hot')}>
            <span className="dot stage-dot hot" aria-hidden="true" /><span className="lbl">Hot</span>
            {hotN !== null ? <span className="count num">{hotN.toLocaleString('th-TH')}</span> : null}
          </button>
          {FOLLOW_CHIPS.map((c, i) => {
            const n = c.count && counts ? counts[c.count] : null;
            const on = follow === c.value;
            return (
              <button key={c.value} type="button" className={`chip follow-chip ${i === 0 ? 'lead' : ''} ${on ? 'active' : ''}`} data-follow={c.value}
                data-n={n ?? undefined} aria-pressed={on} onClick={() => pickFollow(c.value)}>
                <span className="lbl">{c.label}</span>{n !== null ? <span className="count num">{n.toLocaleString('th-TH')}</span> : null}
              </button>
            );
          })}
        </div>
        {sheet ? null : filterFields}
        <span className="sub num" id="nl-count">{busy || total == null ? '' : `${total.toLocaleString('th-TH')} คน`}</span>
      </div>
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap cards nl-cards">
        <table>
          <thead>
            <tr>
              <th className="sel-col" style={{ width: 1 }}>
                <input ref={headBox} type="checkbox" id="nl-sel-page" aria-label="เลือกทุกแถวในหน้านี้" disabled={!rows.length}
                  checked={pageState === 'all' && rows.length > 0} onChange={(e) => setSel((m) => nlSetPage(m, rows, e.target.checked))} />
              </th>
              <th>ชื่อแชต</th><th>ช่องทาง</th><th>เวลาตอบ</th><th>การติดตาม</th><th>สถานะดีล</th><th>มาจากโฆษณา</th><th>ข้อความล่าสุดของลูกค้า</th><th>tag</th><th><span className="sr-only">บันทึก / ส่งข้อความ</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((l) => {
              const w = windowLabel(l);
              const detail = stageDetail(l.stageTag);
              const last = lastContactText(l);
              return (
                <tr key={l.msId} data-ms={l.msId} className={sel.has(l.msId) ? 'sel' : undefined} onClick={(e) => onRowClick(e, l)}>
                  <td className="sel-col">
                    <input type="checkbox" data-nl-sel={l.msId} aria-label={`เลือก ${l.name}`} checked={sel.has(l.msId)} onChange={() => setSel((m) => nlToggle(m, l))} />
                  </td>
                  <td className="c-name">
                    <span className="name-line">
                      <button type="button" className="cust-name" data-nl-open={l.msId} onClick={() => openHistory(l)}>{l.name}</button>
                      {l.chatName ? <CopyNameButton text={l.chatName} /> : null}
                    </span>
                  </td>
                  <td className="c-ch"><span className="nl-ch"><ChIcon p={l.platform} size={16} /><span className="sub">{l.page || platLabel(l.platform)}</span></span></td>
                  <td className="c-win"><span className={`tag nl-win ${w.tone}`} data-win={l.win}>{w.text}</span></td>
                  <td className="c-follow">
                    <div className="nl-follow" data-follow={l.followStatus}>
                      <span className="nl-follow-line">
                        <StatusBadge status={l.followStatus} />
                        {l.queued ? <span className="tag nl-queued" title="มีข้อความรอ worker ส่ง">รอส่ง</span> : null}
                      </span>
                      {l.followStatus === 'callback' ? <DueTag callback={l.callbackDate} today={today} /> : null}
                      {last ? <div className="sub nl-last" title={last}>{last}</div> : null}
                    </div>
                  </td>
                  <td className={l.stage ? 'c-stage' : 'c-stage m-off'}>
                    {l.stage ? (
                      <span className="nl-stage" title={`สถานะดีล: ${l.stageTag ?? STAGE_WORD[l.stage]}`}>
                        <span className={`stage-pill ${l.stage}`} data-stage={l.stage}>{STAGE_WORD[l.stage]}</span>
                        {detail ? <span className="sub">{detail}</span> : null}
                      </span>
                    ) : <span className="sub">—</span>}
                  </td>
                  <td className={l.adTitle ? 'c-ad' : 'c-ad m-off'}>
                    {l.adTitle ? (
                      <div className="nl-ad">
                        {l.segmentCategory ? (
                          <span className="tag seg-tag" data-seg={l.segmentCategory} title={segmentLabel({ category: l.segmentCategory, model: l.segmentModel })}>
                            {segmentLabel({ category: l.segmentCategory, model: l.segmentModel }, true)}
                          </span>
                        ) : null}
                        <span className="sub" title={l.postId ? `post ${l.postId}` : undefined}><span aria-hidden="true">📣</span> {l.adTitle}</span>
                        {l.campaign ? (
                          <span className={`sub nl-camp ${l.campaign === AD_AMBIGUOUS ? 'muted' : ''}`} title={l.adset ? `ชุดโฆษณา: ${l.adset}` : undefined}>
                            แคมเปญ: {l.campaign}
                          </span>
                        ) : null}
                        {l.firstAdTitle && l.firstAdTitle !== l.adTitle ? (
                          <span className="sub nl-first" title={l.firstCampaign ? `แคมเปญ: ${l.firstCampaign}` : undefined}>แอดแรก: {l.firstAdTitle}</span>
                        ) : null}
                      </div>
                    ) : <span className="sub">—</span>}
                  </td>
                  <td className="c-msg"><div className="nl-msg">{l.lastText || '—'}</div><div className="sub num">{fmtDT(l.lastAt)}</div></td>
                  <td className="c-tag">{l.ownerTag ? <span className="tag">{l.ownerTag}</span> : <span className="sub">ไม่มี tag</span>}</td>
                  <td className="c-act">
                    <div className="nl-act">
                      <button type="button" className="btn sm" data-nl-log={l.msId} onClick={() => openLog(l)}>บันทึก</button>
                      <button type="button" className="btn sm primary" data-nl-send={l.msId} onClick={() => openSend([l])}>ส่งข้อความ</button>
                    </div>
                  </td>
                </tr>
              );
            }) : emptyText ? (
              <tr><td colSpan={10} className="empty">{emptyText}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        <button className="btn sm" data-nl="prev" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← ก่อนหน้า</button>
        <span className="sub num">{pageRange(page, rows.length, total)}</span>
        <button className="btn sm" data-nl="next" disabled={!canNext(page, rows.length, total)} onClick={() => setPage((p) => p + 1)}>ถัดไป →</button>
      </div>
      {sheet ? (
        <FilterSheet onClose={closeSheet} onClear={() => { setPick(''); setStage(''); setCategory(''); setPage(0); }} canClear={sheetCount > 0}
          doneText={busy || total == null ? 'ดูผลลัพธ์' : `ดูลูกค้า ${total.toLocaleString('th-TH')} คน`}>
          {filterFields}
        </FilterSheet>
      ) : null}
      <SelectionBar count={sel.size} max={max} unit="ห้อง" onClear={() => setSel(new Map())} onSend={() => { if (bar.canSend) openSend([...sel.values()]); }} />
    </>
  );
}
