'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { BasePage } from '@/components/campaigns/BasePage';
import { pageBrand } from '@/lib/domain/brand';
import { mineTabFromSearch, mineTabSearch, ownerParam, type MineTab } from '@/lib/domain/newLeads';
import { useAppState } from '@/lib/state/AppProvider';
import { useActor } from '@/lib/state/useActor';
import { NewLeadsPanel } from './NewLeadsPanel';
import { useNewLeadCounts } from './useNewLeadCounts';

/**
 * /mine: ลูกค้าเก่า (BasePage เดิม) / ลูกค้าใหม่ (?tab=new)
 * - แท็บมาจาก URL (useSearchParams) ทุก render: ลิงก์ "ลูกค้าของฉัน" ในเมนูซ้าย (/mine) กลับแท็บเก่าเอง
 * - สลับแท็บแก้เฉพาะ tab ใน query (ตัวกรองของ BasePage คงอยู่ กลับมาแล้วได้ตัวกรองเดิม)
 * - ตัวเลขบนแท็บ "ลูกค้าใหม่" = จำนวนเร่งด่วนของขอบเขตเริ่มต้น (ของฉัน / เซลล์ที่หัวหน้าดูแทน) ซ่อนเมื่อ 0
 */
export function MineTabs() {
  const tab = mineTabFromSearch(useSearchParams().toString());
  const { isAdmin, brand } = useAppState();
  const { forUser } = useActor();
  const b = pageBrand(brand);
  const owner = ownerParam({ isAdmin, forUser, pick: '' });
  // version: เพิ่มหลังบันทึก/ส่งข้อความในแท็บลูกค้าใหม่ → โหลดรายการ + ตัวเลข (แท็บ/ชิป) ใหม่
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const counts = useNewLeadCounts(owner, b || null, version);
  const urgent = counts?.urgent ?? 0;
  const go = (t: MineTab) => {
    if (t === tab) return;
    // state = null: Next.js ผูก history.replaceState กับ useSearchParams (คัดลอก state ภายในเอง) จึง render แท็บใหม่เอง
    // (ส่ง window.history.state ที่มี __NA จะข้ามการผูกนี้ — แบบที่ BasePage ใช้เขียนตัวกรอง)
    window.history.replaceState(null, '', `${window.location.pathname}${mineTabSearch(t, window.location.search)}`);
  };
  return (
    <>
      <div className="seg mine-tabs" role="tablist" id="mine-tabs">
        <button type="button" role="tab" aria-selected={tab === 'old'} className={tab === 'old' ? 'active' : ''} data-tab="old" onClick={() => go('old')}>ลูกค้าเก่า</button>
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'active' : ''} data-tab="new" onClick={() => go('new')}>
          ลูกค้าใหม่
          {urgent > 0 ? <span className="tab-badge num" id="mine-new-urgent" title={`เร่งด่วน ${urgent.toLocaleString('th-TH')} คน`}>{urgent.toLocaleString('th-TH')}</span> : null}
        </button>
      </div>
      {tab === 'new' ? <NewLeadsPanel shared={{ owner, counts, version, bump }} /> : <BasePage scope="mine" />}
    </>
  );
}
