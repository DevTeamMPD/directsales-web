'use client';

import { useEffect, useRef, useState } from 'react';
import { AiDraftBatchModal } from '@/components/modals/AiDraftBatchModal';
import { SendOutreachModal } from '@/components/modals/SendOutreachModal';
import { errorMessage } from '@/lib/api/errors';
import { mapPoolRow } from '@/lib/api/map';
import { claimCustomer, getRepeatDue } from '@/lib/api/rpc';
import type { Brand } from '@/lib/constants';
import { AI_BATCH_MAX } from '@/lib/domain/aiDraftBatch';
import { defaultOutreachBrand, pageCheckState, setPageSelected, toggleSelect, type SelRow } from '@/lib/domain/outreach';
import type { BaseScopeKey } from '@/lib/domain/pool';
import {
  BAR_DUE_AT, barPct, cycleText, daysSince, draftPlan, mapRepeat, mapRepeatCounts, mergeKept, repeatStatus, timesText, type RepeatCounts, type RepeatRow,
} from '@/lib/domain/repeat';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { BrandTags } from './BrandTags';

/**
 * รายการ "ถึงรอบซื้อซ้ำ" (ล็อกอินจริงเท่านั้น) — แสดงแทนตารางของ /mine, /pool เมื่อกดชิป #base-repeat
 * dsales_repeat_due(scope, แบรนด์ใหญ่): เรียงจากเลยรอบนานสุดก่อน สูงสุด 100 แถว · ติ๊กได้สูงสุด AI_BATCH_MAX (20) คน
 * "AI ร่างข้อความ": แถวที่ยังไม่มีลีดจองให้ก่อน (dsales_claim_customer เหมือน "เข้า Direct Sale") แล้วเปิดป๊อปอัปร่างหลายคน
 */
export function RepeatPanel({ scope, brand, onCounts }: { scope: BaseScopeKey; brand: '' | Brand; onCounts?: (c: RepeatCounts) => void }) {
  const { poolVersion } = useAppState();
  const { actorId: meId, forUser } = useActor();
  const { openModal, once, upsertLead, dispatch, toast, handleAuthError } = useActions();
  const [data, setData] = useState<{ rows: RepeatRow[]; counts: RepeatCounts | null; err: string }>({ rows: [], counts: null, err: '' });
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<ReadonlyMap<string, SelRow>>(() => new Map());
  const [working, setWorking] = useState(false);
  // แถวที่เพิ่งจองจากหน้านี้ (ถังกลาง: จองแล้วหลุดจากรายการของ RPC) — เก็บไว้แสดงต่อจนกว่าจะออกจากหน้า กันลูกค้า "หาย" หลังกดร่าง
  const kept = useRef(new Map<string, RepeatRow>());
  const headBox = useRef<HTMLInputElement>(null);
  const asUser = scope === 'mine' ? forUser : null;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getRepeatDue(scope, brand || null, asUser)
      .then((res) => {
        if (!alive) return;
        const counts = mapRepeatCounts(res?.counts);
        const fresh = (res?.rows || []).map((r) => ({ ...mapPoolRow(r, meId), repeat: mapRepeat(r.repeat) }));
        setData({ rows: mergeKept(fresh, [...kept.current.values()]), counts, err: '' });
        onCounts?.(counts);
      })
      .catch((e: unknown) => {
        if (alive && !handleAuthError(e)) setData((d) => ({ ...d, err: 'โหลดรายการถึงรอบซื้อซ้ำไม่สำเร็จ: ' + errorMessage(e) }));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [scope, brand, asUser, meId, poolVersion, onCounts, handleAuthError]);

  const { rows, counts } = data;
  const pageState = pageCheckState(sel, rows);
  useEffect(() => {
    if (headBox.current) headBox.current.indeterminate = pageState === 'some';
  }, [pageState]);
  const over = sel.size > AI_BATCH_MAX;

  /** จองแถวที่ยังไม่มีลีด แล้วเปิดป๊อปอัป AI ร่างหลายคน */
  const openDraft = (picked: ReadonlyArray<RepeatRow | SelRow>) =>
    once('repeat-draft', async () => {
      const byPhone = new Map(rows.map((r) => [r.phone, r] as const));
      const full = picked.flatMap((p) => { const r = byPhone.get(p.phone); return r ? [r] : []; });
      const plan = draftPlan(full, brand);
      const leads = [...plan.ready];
      const notes = [...plan.skipped];
      setWorking(true);
      try {
        for (const c of plan.claim) {
          try {
            const lj = await claimCustomer(c.phone, c.brand, null, forUser);
            upsertLead(lj);
            leads.push({ id: lj.id, name: c.name });
            const row = byPhone.get(c.phone);
            if (row) kept.current.set(c.phone, { ...row, leadId: lj.id, mine: true, taken: meId });
          } catch (e) {
            if (handleAuthError(e)) return;
            notes.push(`${c.name}: ${errorMessage(e)}`);
          }
        }
      } finally {
        setWorking(false);
      }
      if (plan.claim.length) dispatch({ type: 'invalidatePool' });
      const claimed = leads.length - plan.ready.length;
      if (notes.length) toast(`ข้าม ${notes.length} คน — ${notes[0]}${notes.length > 1 ? ' …' : ''}`);
      else if (claimed) toast(`จองเข้า Direct Sale แล้ว ${claimed} คน — ดูต่อได้ที่หน้า Direct Sale`);
      if (leads.length) openModal(<AiDraftBatchModal leads={leads} onSent={() => setSel(new Map())} />, 'lg');
    });
  const openSend = () => {
    const picked = [...sel.values()];
    openModal(<SendOutreachModal rows={picked} defaultBrand={defaultOutreachBrand(picked, brand)} onSent={() => setSel(new Map())} />);
  };

  return (
    <>
      <div className="repeat-info" id="repeat-info">
        <span><b>ถึงรอบซื้อซ้ำ</b> = ลูกค้าที่ซื้อของชิ้นเดิมซ้ำ 3 ครั้งขึ้นไป และตอนนี้ใกล้ถึงหรือเลยรอบปกติของตัวเอง</span>
        {counts ? (
          <span className="repeat-sum num">
            <span>เลยรอบ <b className="over">{counts.over.toLocaleString('th-TH')}</b></span>
            <span>ถึงรอบวันนี้ <b className="due">{counts.today.toLocaleString('th-TH')}</b></span>
            <span>อีกไม่เกิน 7 วัน <b className="soon">{counts.soon.toLocaleString('th-TH')}</b></span>
          </span>
        ) : null}
      </div>
      {data.err ? <div className="login-err">{data.err}</div> : null}
      <div className="card table-wrap">
        <table id="repeat-table">
          <thead>
            <tr>
              <th className="sel-col" style={{ width: 1 }}>
                <input
                  ref={headBox} type="checkbox" id="repeat-sel-page" aria-label="เลือกทุกแถว" disabled={!rows.length}
                  checked={pageState === 'all' && rows.length > 0} onChange={(e) => setSel((m) => setPageSelected(m, rows, e.target.checked))}
                />
              </th>
              <th>ลูกค้า</th><th>สินค้าที่ซื้อประจำ</th><th className="m-hide">รอบปกติ</th><th className="m-hide">ซื้อล่าสุด</th><th>ตอนนี้อยู่ตรงไหนของรอบ</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((r) => {
              const st = repeatStatus(r.repeat);
              return (
                <tr key={r.phone} className={sel.has(r.phone) ? 'sel' : undefined}>
                  <td className="sel-col">
                    <input type="checkbox" data-repeat-sel={r.phone} aria-label={`เลือก ${r.name}`} checked={sel.has(r.phone)} onChange={() => setSel((m) => toggleSelect(m, r))} />
                  </td>
                  <td>
                    <b>{r.name}</b>
                    <div className="sub mono">{r.phone}</div>
                    <div className="sub"><BrandTags brands={r.brands} />{r.segment ? <> · {r.segment}</> : null}{r.takenName ? <> · {r.takenName}</> : null}</div>
                    {kept.current.has(r.phone) ? <span className="tag" data-repeat-claimed={r.phone}>อยู่ใน Direct Sale แล้ว</span> : null}
                  </td>
                  <td>
                    <div>{r.repeat.product}</div>
                    <div className="sub">{timesText(r.repeat.times)}</div>
                  </td>
                  <td className="num m-hide">{cycleText(r.repeat.cycleDays)}</td>
                  <td className="num m-hide">{daysSince(r.repeat).toLocaleString('th-TH')} วันก่อน</td>
                  <td>
                    <span className={`badge ${st.cls} plain`}>{st.text}</span>
                    <div className={`repeat-bar ${st.cls}`} aria-hidden="true">
                      <i style={{ width: `${barPct(r.repeat)}%` }} /><em style={{ left: `${BAR_DUE_AT}%` }} />
                    </div>
                  </td>
                  <td className="r">
                    <button type="button" className="btn sm" data-repeat-draft={r.phone} disabled={working} onClick={() => void openDraft([r])}>AI ร่างข้อความ</button>
                  </td>
                </tr>
              );
            }) : (
              <tr><td colSpan={7} className="empty">{loading ? 'กำลังโหลด…' : 'ยังไม่มีลูกค้าที่ถึงรอบซื้อซ้ำในตอนนี้'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length ? (
        <p className="help">ขีดบนแถบ = วันที่ถึงรอบ · เรียงจากเลยรอบนานสุดก่อน · แสดง {rows.length.toLocaleString('th-TH')} จาก {(counts?.total ?? rows.length).toLocaleString('th-TH')} คน</p>
      ) : null}
      {sel.size ? (
        <div className="panel" id="repeat-bar" style={{ position: 'sticky', bottom: 12, zIndex: 4, boxShadow: 'var(--shadow)' }}>
          <div className="panel-b toolbar">
            <b className="num">เลือก {sel.size.toLocaleString('th-TH')} คน</b>
            {over ? <span className="sub" style={{ color: 'var(--bad)' }}>เกิน {AI_BATCH_MAX} คน — เอาออกบางคนก่อน</span> : <span className="sub">สูงสุด {AI_BATCH_MAX} คนต่อครั้ง</span>}
            <span style={{ flex: 1 }} />
            <button type="button" className="btn" id="repeat-clear" onClick={() => setSel(new Map())}>ล้าง</button>
            <button type="button" className="btn" id="repeat-send" disabled={over || working} onClick={openSend}><span className="lbl-long">ส่งข้อความ (template)</span><span className="lbl-short">ส่ง</span></button>
            <button type="button" className="btn primary" id="repeat-ai" disabled={over || working} onClick={() => void openDraft([...sel.values()])}>
              {working ? 'กำลังเตรียม…' : <><span className="lbl-long">AI ร่างข้อความ {sel.size.toLocaleString('th-TH')} คน</span><span className="lbl-short">AI ร่าง</span></>}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
