'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { setCampaignClaimMode } from '@/lib/api/rpc';
import type { Campaign, ClaimMode } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE, MODES } from '@/lib/constants';
import { SETUP_TABS, setupTabFromSearch, setupTabSearch, type SetupTab } from '@/lib/domain/setup';
import { fmtDate } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { TeamTab } from './TeamTab';
import { WorkerPanel } from './WorkerPanel';

/**
 * ตั้งค่า (renderSetup L369-382) หัวหน้าเท่านั้น — spec 2026-12-14 ข้อ 6: 3 แท็บ ?tab=team (ค่าเริ่ม) / campaigns / worker
 * - ทีมเซลล์ + tag JST รวมเป็นแท็บเดียว (TeamTab), แคมเปญ = การ์ดเดิม (ยังเทียบกับ prototype), Worker (WorkerPanel)
 * - Template ข้อความย้ายไป /templates แล้ว (บรรทัดแจ้งเหนือแท็บ)
 * - ไม่มีการ์ด "ข้อมูลตัวอย่าง" (รีเซ็ต localStorage ของโหมดตัวอย่าง)
 */
export function SetupPage() {
  const tab = setupTabFromSearch(useSearchParams().toString());
  const go = (t: SetupTab) => {
    if (t === tab) return;
    // state = null ให้ useSearchParams render แท็บใหม่เอง (แบบ MineTabs)
    window.history.replaceState(null, '', `${window.location.pathname}${setupTabSearch(t, window.location.search)}`);
  };
  return (
    <div className="setup">
      <div className="setup-moved" id="setup-moved">
        Template ข้อความ ย้ายไปอยู่เมนู Tool › Template ข้อความ แล้ว <Link href="/templates">ไปที่ Template →</Link>
      </div>
      <div className="seg setup-tabs" role="tablist" id="setup-tabs">
        {SETUP_TABS.map((t) => (
          <button
            key={t.key} type="button" role="tab" id={`setup-tab-${t.key}`} aria-controls="setup-panel" aria-selected={tab === t.key}
            className={tab === t.key ? 'active' : ''} data-tab={t.key} onClick={() => go(t.key)}
          >
            <span className="lbl-long">{t.long}</span>
            <span className="lbl-short">{t.short}</span>
          </button>
        ))}
      </div>
      <div className="settings setup-panel" role="tabpanel" id="setup-panel" aria-labelledby={`setup-tab-${tab}`}>
        {tab === 'team' ? <TeamTab /> : tab === 'campaigns' ? <CampaignPanel /> : <WorkerPanel />}
      </div>
    </div>
  );
}

function CampaignPanel() {
  const { campaigns, live } = useAppState();
  const { dispatch, toast, handleAuthError } = useActions();
  // แคมเปญที่กำลังบันทึก: ล็อกช่องเลือกไว้จนเสร็จ กันเปลี่ยนซ้อนแล้วคืนค่าผิดเมื่อครั้งแรกล้ม
  const [saving, setSaving] = useState<string | null>(null);

  async function onMode(c: Campaign, mode: ClaimMode) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    if (saving) return;
    setSaving(c.id);
    dispatch({ type: 'upsertCampaign', campaign: { ...c, claimMode: mode } }); // L898: เปลี่ยนใน state ก่อน แล้วค่อยบันทึก
    try {
      await setCampaignClaimMode(c.id, mode);
      toast('บันทึกวิธีจองลีดแล้ว');
    } catch (e) {
      dispatch({ type: 'upsertCampaign', campaign: c });
      if (!handleAuthError(e)) toast('บันทึกไม่สำเร็จ');
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-h"><h2>แคมเปญ</h2></div>
      <div className="panel-b">
        {campaigns.map((c) => (
          <div key={c.id} className="list-row">
            <div><b>{c.name}</b><div className="sub">{fmtDate(c.start)} – {fmtDate(c.end)}</div></div>
            <span className={`tag ${c.brand === 'bebeplay' ? 'bebe' : 'host'}`}>{BRAND[c.brand]}</span>
            <select className="select" data-claimmode={c.id} aria-label="วิธีจองลีด" value={c.claimMode || 'self'} disabled={saving === c.id} onChange={(e) => void onMode(c, e.target.value as ClaimMode)}>
              {(Object.keys(MODES) as ClaimMode[]).map((k) => <option key={k} value={k}>{MODES[k]}</option>)}
            </select>
          </div>
        ))}
        <p className="help" style={{ marginTop: 10 }}>สร้างแคมเปญใหม่ได้ที่เมนู แคมเปญ → Bebeplay / Hosttail (เฉพาะหัวหน้า)</p>
      </div>
    </div>
  );
}
