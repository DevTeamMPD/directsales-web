'use client';

import type { Template, TemplateUsage } from '@/lib/api/types';
import { BRAND, PATHS } from '@/lib/constants';
import {
  AUDIENCE_LABEL, AUDIENCES, audienceOf, emptyText, usageFor, type AudienceFilter, type StatusFilter, type TemplateFilter,
} from '@/lib/domain/templates';

interface Props {
  /** null = กำลังโหลด */
  all: ReadonlyArray<Template> | null;
  list: ReadonlyArray<Template>;
  filter: TemplateFilter;
  onFilter: (f: TemplateFilter) => void;
  usage: ReadonlyArray<TemplateUsage>;
  selected: string | null;
  onOpen: (id: string) => void;
}

/** รายการ template (ซ้าย): ค้น + ชิปกลุ่ม + สถานะ · การ์ดละ 1 template (spec 2026-12-14 ข้อ 4) */
export function TemplateList({ all, list, filter, onFilter, usage, selected, onOpen }: Props) {
  const set = (p: Partial<TemplateFilter>) => onFilter({ ...filter, ...p });
  return (
    <div className="panel tpl-list" id="tpl-list">
      <div className="panel-b tpl-filters">
        <label className="search" htmlFor="tpl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="tpl-q" type="search" placeholder="ค้นชื่อหรือข้อความ" value={filter.q} onChange={(e) => set({ q: e.target.value })} />
        </label>
        <div className="tpl-filter-row">
          <div className="chip-row" id="tpl-aud-filter" role="group" aria-label="ใช้กับ">
            {(['all', ...AUDIENCES] as AudienceFilter[]).map((a) => (
              <button key={a} type="button" className={`chip${filter.audience === a ? ' active' : ''}`} data-aud-filter={a} aria-pressed={filter.audience === a} onClick={() => set({ audience: a })}>
                {a === 'all' ? 'ทั้งหมด' : AUDIENCE_LABEL[a]}
              </button>
            ))}
          </div>
          <select className="select" id="tpl-status" aria-label="สถานะ" value={filter.status} onChange={(e) => set({ status: e.target.value as StatusFilter })}>
            <option value="all">เปิด + ปิดใช้</option>
            <option value="active">เปิดใช้</option>
            <option value="inactive">ปิดใช้</option>
          </select>
        </div>
      </div>
      <div className="tpl-cards">
        {all === null ? (
          <p className="help">กำลังโหลด template…</p>
        ) : list.length ? (
          list.map((t) => {
            const u = usageFor(usage, t.id);
            return (
              <button key={t.id} type="button" className={`tpl-card${selected === t.id ? ' on' : ''}`} data-tpl={t.id} aria-pressed={selected === t.id} onClick={() => onOpen(t.id)}>
                <span className="tpl-card-h">
                  <b>{t.name}</b>
                  {t.active ? <span className="badge s-won plain">เปิดใช้</span> : <span className="badge s-new plain">ปิดใช้</span>}
                </span>
                <span className="tpl-card-tags">
                  <span className={`tag ${t.brand === 'bebeplay' ? 'bebe' : 'host'}`}>{BRAND[t.brand]}</span>
                  {audienceOf(t).map((a) => <span key={a} className="tag" data-aud={a}>{AUDIENCE_LABEL[a]}</span>)}
                </span>
                <span className="tpl-card-body">{t.body}</span>
                <span className="sub">{u ? `ใช้ส่งแล้ว ${u.batches.toLocaleString('th-TH')} ชุด` : 'ยังไม่เคยใช้ส่ง'}</span>
              </button>
            );
          })
        ) : (
          <div className="empty" style={{ padding: 24 }}>{emptyText(all, filter)}</div>
        )}
      </div>
    </div>
  );
}
