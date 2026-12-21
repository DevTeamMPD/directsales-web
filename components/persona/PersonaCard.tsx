'use client';

import { useEffect, useState } from 'react';
import { getPersona } from '@/lib/api/rpc';
import type { PersonaJson } from '@/lib/api/types';
import { childText, hasPersonaInfo, petText, warrantySoon, warrantyText } from '@/lib/domain/persona';
import { fmtDate } from '@/lib/format';
import { BRAND } from '@/lib/constants';
import { useActions, useAppState } from '@/lib/state/AppProvider';

type Load = { phone: string; state: 'loading' } | { phone: string; state: 'done'; p: PersonaJson | null } | { phone: string; state: 'error' };

/** การ์ด "ข้อมูลจาก CDP" ในป๊อปอัปลูกค้า (P3 แผน 3.1) — ล็อกอินจริงเท่านั้น (โหมด fixture ไม่มี CDP และ e2e เทียบข้อความกับ prototype) */
export function PersonaCard({ phone }: { phone: string }) {
  const { live } = useAppState();
  const { handleAuthError } = useActions();
  const [load, setLoad] = useState<Load>({ phone, state: 'loading' });

  useEffect(() => {
    if (!live || !phone) return;
    let alive = true;
    setLoad({ phone, state: 'loading' });
    getPersona(phone).then(
      (p) => alive && setLoad({ phone, state: 'done', p }),
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setLoad({ phone, state: 'error' });
      },
    );
    return () => { alive = false; };
  }, [live, phone, handleAuthError]);

  if (!live || !phone) return null;
  return (
    <section className="persona" aria-label="ข้อมูลจาก CDP">
      <div className="persona-h"><b>ข้อมูลจาก CDP</b>{load.state === 'done' && load.p ? <span className="sub">อัปเดต {fmtDate(load.p.refreshedAt.slice(0, 10))}</span> : null}</div>
      <PersonaBody load={load} />
    </section>
  );
}

function PersonaBody({ load }: { load: Load }) {
  if (load.state === 'loading') return <div className="sub">กำลังโหลด…</div>;
  if (load.state === 'error') return <div className="sub">โหลดข้อมูล CDP ไม่สำเร็จ</div>;
  const p = load.p;
  if (!p) return <div className="sub">ลูกค้ายังไม่ได้สมัครสมาชิก CDP</div>;
  const brands = p.brands.map((b) => BRAND[b as keyof typeof BRAND] ?? b).join(', ');
  return (
    <>
      <div className="persona-tags">
        {brands ? <span className="tag">สมาชิก {brands}</span> : null}
        {p.lineFollow ? <span className="tag persona-line">ติดตาม LINE</span> : null}
        {p.gender ? <span className="tag">{p.gender === 'female' ? 'หญิง' : 'ชาย'}</span> : null}
        {p.province ? <span className="tag">{p.province}</span> : null}
      </div>
      {p.children.length ? (
        <div className="persona-row"><span className="persona-k">ลูก</span>
          <span className="persona-v">{p.children.map((c, i) => <span key={i} className={`tag persona-kid${c.due ? ' due' : ''}`}>{childText(c)}</span>)}</span>
        </div>
      ) : null}
      {p.pets.length ? (
        <div className="persona-row"><span className="persona-k">สัตว์เลี้ยง</span>
          <span className="persona-v">{p.pets.map((x, i) => <span key={i} className="tag">{petText(x)}</span>)}</span>
        </div>
      ) : null}
      {p.warranties.length ? (
        <div className="persona-row"><span className="persona-k">ประกัน</span>
          <ul className="persona-list">
            {p.warranties.map((w, i) => (
              <li key={`${w.sku}-${i}`}>
                <span>{w.product || w.sku}</span>
                <span className={`sub${warrantySoon(w) ? ' persona-soon' : ''}`}>{w.expiresOn ? `หมด ${fmtDate(w.expiresOn)} · ` : ''}{warrantyText(w)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!hasPersonaInfo(p) ? <div className="sub">สมัครสมาชิกแล้ว แต่ยังไม่ได้กรอกข้อมูลลูก / สัตว์เลี้ยง</div> : null}
    </>
  );
}
