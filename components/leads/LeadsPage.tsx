'use client';

import { useMemo, useState } from 'react';
import { TopbarActions } from '@/components/shell/TopbarActions';
import { AiStatusModal } from '@/components/modals/AiStatusModal';
import { PickFromBucketModal } from '@/components/modals/PickFromBucketModal';
import { inBrand } from '@/lib/domain/brand';
import type { LeadsTab } from '@/lib/domain/aiQuestions';
import { filtered, mineOrAll } from '@/lib/domain/leads';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { AiQuestionsPanel } from './AiQuestionsPanel';
import { LeadSummaryBar } from './LeadSummaryBar';
import { LeadTable } from './LeadTable';
import { LeadToolbar } from './LeadToolbar';
import { PeriodCard } from './PeriodCard';
import { useAiQuestions } from './useAiQuestions';
import { useVerifyMine } from './useVerifyMine';

/** หน้า Direct Sale: หัวหน้าเห็นทุกลีด เซลล์เห็นเฉพาะของตัวเอง (mineOrAll) · เฉพาะแบรนด์ใหญ่ที่เลือกใน topbar */
export function LeadsPage() {
  const { leads, meId, isAdmin, ui, today, brand, live, viewAs } = useAppState();
  const { openModal } = useActions();
  // หัวหน้าดูในมุมมองเซลล์ = เฉพาะลีดของเซลล์คนนั้น
  const base = useMemo(
    () => leads.filter((l) => (viewAs ? l.owner === viewAs : mineOrAll(l, { meId, isAdmin })) && inBrand(brand, l.brand)),
    [leads, meId, isAdmin, brand, viewAs],
  );
  const list = useMemo(() => filtered(base, { ...ui, today }), [base, ui, today]);
  useVerifyMine();
  // แท็บ "รอเซลล์ตอบ": คำถามของลูกค้าที่ AI ตอบจากข้อมูลไม่ได้ (ล็อกอินจริงเท่านั้น — โหมด fixture หน้าเดิม)
  const [tab, setTab] = useState<LeadsTab>('leads');
  const [qStatus, setQStatus] = useState<'open' | 'answered'>('open');
  const ask = useAiQuestions(tab === 'ask', qStatus);
  return (
    <>
      <TopbarActions>
        {isAdmin && live ? (
          <button className="btn" id="ai-run" onClick={() => openModal(<AiStatusModal leads={list} scopeText="ลีดตามตัวกรองที่เลือกอยู่" />)}>
            <span className="lbl-long">วิเคราะห์สถานะ (AI)</span><span className="lbl-short">AI</span>
          </button>
        ) : null}
        <button className="btn primary" id="add-lead" onClick={() => openModal(<PickFromBucketModal />, 'sm')}>
          <span className="lbl-long">+ เพิ่มลูกค้าจากถังลูกค้าทั้งหมด</span><span className="lbl-short">+ จากถัง</span>
        </button>
      </TopbarActions>
      {live ? (
        <div className="seg lead-tabs" role="tablist" id="lead-tabs">
          <button type="button" role="tab" aria-selected={tab === 'leads'} className={tab === 'leads' ? 'active' : ''} data-tab="leads" onClick={() => setTab('leads')}>ลีดทั้งหมด</button>
          <button type="button" role="tab" aria-selected={tab === 'ask'} className={tab === 'ask' ? 'active' : ''} data-tab="ask" onClick={() => setTab('ask')}>
            รอเซลล์ตอบ
            {ask.open > 0 ? <span className="tab-badge num" id="lead-ask-count" title={`คำถามที่ AI ตอบไม่ได้ ${ask.open.toLocaleString('th-TH')} รายการ`}>{ask.open.toLocaleString('th-TH')}</span> : null}
          </button>
        </div>
      ) : null}
      {live && tab === 'ask' ? (
        <AiQuestionsPanel rows={ask.rows} loading={ask.loading} status={qStatus} onStatus={setQStatus} onChanged={ask.reload} />
      ) : (
        <>
          <LeadSummaryBar leads={base} today={today} />
          <LeadToolbar base={base} withCampSelect period={<PeriodCard />} shown={list.length} />
          <LeadTable list={list} opts={{ selectable: true, rfm: true }} />
        </>
      )}
    </>
  );
}
