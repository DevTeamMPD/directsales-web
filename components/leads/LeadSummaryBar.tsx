'use client';

import { useMemo } from 'react';
import type { Lead } from '@/lib/api/types';
import { leadSummary, statusDist, todoText } from '@/lib/domain/leadSummary';
import { baht } from '@/lib/format';

/**
 * ส่วนสรุปเหนือรายการของหน้า Direct Sale (ธีมทางการ 2026-12): แถวตัวเลข 4 ช่อง + แถบสัดส่วนสถานะ
 * นับจากลีดของหน้า (ตามมุมมอง + แบรนด์ใหญ่) ก่อนกรองสถานะ/คำค้น · แสดงผลอย่างเดียว ไม่มีปุ่ม (ตัวกรองสถานะคือชิปด้านล่าง)
 * ไม่มีใน prototype — e2e ไม่เทียบส่วนนี้กับ legacy (id #lead-summary)
 */
export function LeadSummaryBar({ leads, today }: { leads: Lead[]; today: string }) {
  const s = useMemo(() => leadSummary(leads, today), [leads, today]);
  const dist = useMemo(() => statusDist(leads), [leads]);
  const cells: Array<{ key: string; label: string; value: string; sub: string; color: string }> = [
    { key: 'todo', label: 'ต้องดำเนินการวันนี้', value: `${s.todo.toLocaleString('th-TH')} ราย`, sub: todoText(s), color: 'var(--accent)' },
    { key: 'holding', label: 'ลีดที่ถืออยู่', value: `${s.holding.toLocaleString('th-TH')} ราย`, sub: 'ยังไม่ปิดการขาย', color: 'var(--grey)' },
    { key: 'won', label: 'ปิดการขายเดือนนี้', value: `${s.wonMonth.toLocaleString('th-TH')} ราย`, sub: `ยอดรวม ${baht(Math.round(s.wonAmount))}`, color: 'var(--ok)' },
    { key: 'release', label: 'ใกล้ครบ 30 วัน', value: `${s.releasing.toLocaleString('th-TH')} ราย`, sub: 'จะคืนถังกลางอัตโนมัติ', color: 'var(--warn)' },
  ];
  return (
    <section id="lead-summary" className="lead-summary" aria-label="สรุปลีด">
      <div className="stat-strip">
        {cells.map((c) => (
          <div key={c.key} className="stat-cell" data-stat={c.key}>
            <div className="stat-label"><i style={{ background: c.color }} />{c.label}</div>
            <div className="stat-value num">{c.value}</div>
            <div className="sub">{c.sub}</div>
          </div>
        ))}
      </div>
      {leads.length ? (
        <div className="dist card">
          <div className="dist-head"><b>สถานะของลีด</b><span className="sub num">ทั้งหมด {leads.length.toLocaleString('th-TH')} ราย</span></div>
          <div className="dist-bar" role="img" aria-label={dist.map((d) => `${d.label} ${d.n}`).join(', ')}>
            {dist.filter((d) => d.n > 0).map((d) => <i key={d.status} style={{ flexGrow: d.n, background: d.color }} />)}
          </div>
          <div className="dist-legend">
            {dist.map((d) => (
              <span key={d.status} data-dist={d.status}><i style={{ background: d.color }} />{d.label} <b className="num">{d.n.toLocaleString('th-TH')}</b> <span className="sub num">({d.pct}%)</span></span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
