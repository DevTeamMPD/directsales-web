'use client';

import { useState } from 'react';
import { BasePage } from '@/components/campaigns/BasePage';
import { mineTabFromSearch, mineTabSearch, type MineTab } from '@/lib/domain/newLeads';
import { NewLeadsPanel } from './NewLeadsPanel';

/** /mine: ลูกค้าเก่า (BasePage เดิม) / ลูกค้าใหม่ (?tab=new) — render หลังโหลดฝั่ง client เหมือน BasePage จึงอ่าน URL ตอนเริ่มได้ */
export function MineTabs() {
  const [tab, setTab] = useState<MineTab>(() => (typeof window === 'undefined' ? 'old' : mineTabFromSearch(window.location.search)));
  const go = (t: MineTab) => {
    if (t === tab) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${mineTabSearch(t)}`);
    setTab(t);
  };
  return (
    <>
      <div className="seg mine-tabs" role="tablist" id="mine-tabs">
        <button type="button" role="tab" aria-selected={tab === 'old'} className={tab === 'old' ? 'active' : ''} data-tab="old" onClick={() => go('old')}>ลูกค้าเก่า</button>
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'active' : ''} data-tab="new" onClick={() => go('new')}>ลูกค้าใหม่</button>
      </div>
      {tab === 'new' ? <NewLeadsPanel /> : <BasePage scope="mine" />}
    </>
  );
}
