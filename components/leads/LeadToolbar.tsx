'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FilterButton, FilterSheet } from '@/components/ui/FilterSheet';
import type { Lead } from '@/lib/api/types';
import { PATHS } from '@/lib/constants';
import { inBrand } from '@/lib/domain/brand';
import { CHIP_DOT, chipLabel, leadFilterCount, statusCounts, STATUS_CHIPS, type CdpFilter, type SortKey } from '@/lib/domain/leads';
import { presetPeriod } from '@/lib/domain/period';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * toolbar ลีด: ค้นหา (กรองทุกตัวอักษร ไม่ debounce — input เดิมไม่ถูกสร้างใหม่ focus/caret จึงอยู่ที่เดิม),
 * ชิปสถานะพร้อมจำนวน (นับจาก base ที่ผ่านช่วงวันที่), แคมเปญ (หน้า Direct Sale — เฉพาะแบรนด์ใหญ่ที่เลือก), เรียง, เซลล์ (หัวหน้า)
 * มือถือ (≤ 760px): เหลือค้นหา + ปุ่ม "ตัวกรอง" + ชิปสถานะแถวเดียว (ซ่อนชิปที่เป็น 0) — แคมเปญ/เรียง/เซลล์ และการ์ดช่วงวันที่ (period) อยู่ในแผ่นตัวกรอง
 * period = การ์ดช่วงวันที่ที่ให้ toolbar นี้ดูแล (จอกว้างแสดงเหนือ toolbar ตามเดิม) · shown = จำนวนรายการหลังกรอง (ข้อความปุ่มปิดแผ่น)
 */
export function LeadToolbar({ base, withCampSelect, period, shown }: { base: Lead[]; withCampSelect: boolean; period?: ReactNode; shown?: number }) {
  const { ui, today, isAdmin, reps, campaigns, brand, live } = useAppState();
  const { setUi } = useActions();
  const counts = useMemo(() => statusCounts(base, ui.period, today), [base, ui.period, today]);
  const brandCamps = useMemo(() => campaigns.filter((c) => inBrand(brand, c.brand)), [campaigns, brand]);
  // แคมเปญที่เลือกไว้เป็นของอีกแบรนด์ (เพิ่งสลับแบรนด์ใหญ่) = กลับเป็นแคมเปญทั้งหมด
  const campOut = withCampSelect && campaigns.some((c) => c.id === ui.camp && !inBrand(brand, c.brand));
  useEffect(() => {
    if (campOut) setUi({ camp: 'all' });
  }, [campOut, setUi]);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // ตัวกรองสมาชิก CDP เฉพาะล็อกอินจริง (โหมด fixture ไม่มีข้อมูล CDP และ e2e เทียบช่องกรอกกับ prototype)
  const has = { camp: withCampSelect, rep: isAdmin, period: period !== undefined, cdp: live };
  const active = leadFilterCount(ui, has);
  const clear = () => setUi({ ...(has.period ? { period: presetPeriod('all', today) } : {}), ...(has.camp ? { camp: 'all' } : {}), ...(has.rep ? { rep: 'all' } : {}), ...(has.cdp ? { cdp: 'all' as const } : {}) });
  const fields = (
    <div className="filter-fields">
      {withCampSelect ? (
        <select id="camp-sel" className="select" aria-label="แคมเปญ" value={campOut ? 'all' : ui.camp} onChange={(e) => setUi({ camp: e.target.value })}>
          <option value="all">แคมเปญทั้งหมด</option>
          <option value="self">เซลล์ขุดเอง</option>
          {brandCamps.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      ) : null}
      <select id="sort-sel" className="select" aria-label="เรียงตาม" value={ui.sort} onChange={(e) => setUi({ sort: e.target.value as SortKey })}>
        <option value="due">เรียง: วันนัดใกล้สุด</option>
        <option value="spend">เรียง: ยอดซื้อสูงสุด</option>
        <option value="none">เรียง: ตามเดิม</option>
      </select>
      {isAdmin ? (
        <select id="rep-sel" className="select" aria-label="เซลล์" value={ui.rep} onChange={(e) => setUi({ rep: e.target.value })}>
          <option value="all">เซลล์ทุกคน</option>
          {reps.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      ) : null}
      {has.cdp ? (
        <select id="cdp-sel" className="select" aria-label="สมาชิก CDP" value={ui.cdp} onChange={(e) => setUi({ cdp: e.target.value as CdpFilter })}>
          <option value="all">CDP: ทุกคน</option>
          <option value="cdp">CDP: เฉพาะสมาชิก</option>
          <option value="non">CDP: ไม่ใช่สมาชิก</option>
        </select>
      ) : null}
    </div>
  );
  return (
    <>
      {period !== undefined && !open ? <div className="filter-fields">{period}</div> : null}
      <div className="toolbar">
        <label className="search has-filter" htmlFor="q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="q" type="search" placeholder="ค้นหา ชื่อ, เบอร์, เลขบิล, ร้านค้า" value={ui.q} onChange={(e) => setUi({ q: e.target.value })} />
        </label>
        <FilterButton id="filter-btn" count={active} onClick={() => setOpen(true)} />
        <div className="chip-row">
          {STATUS_CHIPS.map((s) => (
            <button key={s} className={`chip ${ui.status === s ? 'active' : ''}`} data-chip={s} data-n={s === 'all' ? undefined : counts[s]} onClick={() => setUi({ status: s })}>
              {s === 'all' ? null : <i className="dot" style={{ background: CHIP_DOT[s] }} />}
              {chipLabel(s)} ({counts[s]})
            </button>
          ))}
        </div>
        {open ? null : fields}
      </div>
      {open ? (
        <FilterSheet onClose={close} onClear={clear} canClear={active > 0} doneText={shown === undefined ? 'ดูผลลัพธ์' : `ดู ${shown.toLocaleString('th-TH')} รายการ`}>
          {period}
          {fields}
        </FilterSheet>
      ) : null}
    </>
  );
}
