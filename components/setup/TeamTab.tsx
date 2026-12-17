'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { mapTeamRow } from '@/lib/api/map';
import { addMember, getJstAdminTags, getMemberTags, setMemberActive, setMemberTags } from '@/lib/api/rpc';
import type { JstTagRow, MemberTagsRow, Role } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import { activeToggle, ownedCount, roleLabel, tagChoices, tagsChanged, tagsOf, toggleTag, withMemberTags } from '@/lib/domain/setup';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * แท็บทีมเซลล์ + tag JST (spec 2026-12-14 ข้อ 6) = การ์ดทีม (dsales_team / add_member / set_member_active)
 * รวมกับการผูก tag Admin_* (dsales_jst_admin_tags / dsales_member_tags / dsales_set_member_tags) — tag ละ 1 เจ้าของ
 * บันทึก tag แล้ว DB อัปเดตเจ้าของลูกค้าที่มี tag นั้นทันที → ระหว่างบันทึกปุ่ม/ชิป disabled + "กำลังบันทึก…"
 */
export function TeamTab() {
  const { reps, leads, meId, live } = useAppState();
  const { dispatch, toast, toastError, once, handleAuthError } = useActions();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('sales');
  const [tags, setTags] = useState<JstTagRow[] | null>(live ? null : []);
  const [memberTags, setMemberTagsState] = useState<MemberTagsRow[]>([]);
  const [tagErr, setTagErr] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    Promise.all([getJstAdminTags(), getMemberTags()]).then(
      ([t, m]) => {
        if (!alive) return;
        setTags(t || []);
        setMemberTagsState(m || []);
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setTagErr('โหลด tag ไม่สำเร็จ: ' + errorMessage(e));
        setTags([]);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim()) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('add-member', async () => {
      try {
        const m = await addMember(email, role);
        dispatch({ type: 'upsertRep', rep: mapTeamRow(m) });
        setEmail('');
        toast('เพิ่มเซลล์แล้ว');
      } catch (err) {
        toastError(err);
      }
    });
  }

  async function onToggle(id: string, next: boolean) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once(`member-active:${id}`, async () => {
      try {
        await setMemberActive(id, next);
        const r = reps.find((x) => x.id === id);
        if (r) dispatch({ type: 'upsertRep', rep: { ...r, active: next } });
        dispatch({ type: 'invalidatePool' }); // ปิด/เปิดใช้งาน = ลูกค้าตาม tag ของคนนี้เปลี่ยนเจ้าของทันที
        toast(next ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว');
      } catch (err) {
        toastError(err);
      }
    });
  }

  function startEdit(id: string) {
    setEditing(id);
    setSelected(tagsOf(memberTags, id));
  }

  async function onSaveTags(userId: string) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('member-tags', async () => {
      setSavingTags(true);
      try {
        const next = await setMemberTags(userId, selected);
        setMemberTagsState((m) => withMemberTags(m, userId, next || []));
        dispatch({ type: 'invalidatePool' });
        setEditing(null);
        toast('บันทึก tag แล้ว · คำนวณลูกค้าของเซลล์ใหม่แล้ว');
      } catch (e) {
        toastError(e);
      } finally {
        setSavingTags(false);
      }
    });
  }

  return (
    <div className="panel" id="team-panel">
      <div className="panel-h"><h2>ทีมเซลล์ + tag JST</h2></div>
      <div className="panel-b">
        <p className="help">tag Admin_* ของห้องแชตใน JST ที่ผูกกับเซลล์ = ลูกค้าในห้องที่ติด tag นั้นเป็น &quot;ลูกค้าของฉัน&quot; ของเซลล์คนนั้น (1 tag มีเจ้าของได้คนเดียว)</p>
        {tagErr ? <div className="login-err">{tagErr}</div> : null}
        {reps.map((r) => {
          const t = activeToggle(r, meId);
          const mine = tagsOf(memberTags, r.id);
          const isEdit = editing === r.id;
          const choices = isEdit ? tagChoices(tags || [], memberTags, r.id, selected, reps) : [];
          return (
            <div key={r.id} className={`team-row${isEdit ? ' editing' : ''}`} data-rep={r.id}>
              <div className="list-row">
                <div>
                  <b>{r.name}</b>
                  {r.email ? <div className="sub">{r.email}</div> : null}
                </div>
                <span className="tag">{roleLabel(r.role)}</span>
                {r.active === false ? <span className="badge s-lost plain">ปิดใช้งาน</span> : null}
                <span className="team-tags" data-tags>
                  {tags === null ? <span className="sub">กำลังโหลด tag…</span> : mine.length ? mine.map((x) => <span key={x} className="tag self">{x}</span>) : <span className="sub">ไม่มี tag</span>}
                </span>
                <span className="sub">{ownedCount(leads, r.id)} ลีด</span>
                {tags !== null && !isEdit ? (
                  <button type="button" className="btn sm" data-tag-edit={r.id} disabled={savingTags || editing !== null} onClick={() => startEdit(r.id)}>แก้ tag</button>
                ) : null}
                {t ? <button type="button" className="btn sm" data-member={r.id} onClick={() => void onToggle(r.id, t.next)}>{t.text}</button> : null}
              </div>
              {isEdit ? (
                <div className="team-tag-edit" id="tag-edit">
                  {choices.length ? (
                    <div className="toolbar">
                      {choices.map((c) => (
                        <button
                          key={c.tag} type="button" className={`chip ${c.selected ? 'active' : ''}`} data-tag={c.tag}
                          disabled={savingTags || !!c.owner} title={c.owner ? `เป็นของ ${c.owner}` : undefined}
                          onClick={() => setSelected((s) => toggleTag(s, c.tag))}
                        >
                          {c.tag} ({c.sessions.toLocaleString('th-TH')})
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="empty" style={{ padding: 16 }}>ไม่พบ tag Admin_* ใน JST</div>
                  )}
                  <div className="toolbar">
                    <button type="button" className="btn primary sm" id="tag-save" disabled={savingTags || !tagsChanged(selected, mine)} onClick={() => void onSaveTags(r.id)}>
                      {savingTags ? 'กำลังบันทึก…' : 'บันทึก tag'}
                    </button>
                    <button type="button" className="btn sm" id="tag-cancel" disabled={savingTags} onClick={() => setEditing(null)}>ยกเลิก</button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
        <form className="inline-form" id="rep-form" onSubmit={(e) => void onAdd(e)}>
          <input className="input" id="rep-email" type="email" placeholder="อีเมลเซลล์ (บัญชีที่ใช้ล็อกอิน)" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="select" id="rep-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="sales">เซลล์</option>
            <option value="admin">หัวหน้า</option>
          </select>
          <button className="btn primary">เพิ่ม</button>
        </form>
        <p className="help" style={{ marginTop: 10 }}>เพิ่มได้เฉพาะอีเมลที่มีบัญชีพนักงานในระบบแล้ว บัญชีที่ไม่อยู่ในรายชื่อนี้หรือถูกปิดใช้งานจะเข้าใช้งานไม่ได้</p>
        <p className="help" style={{ marginTop: 6 }}>บันทึก tag แล้วลูกค้าที่มี tag นั้นย้ายไปอยู่ใน &ldquo;ลูกค้าของฉัน&rdquo; ของเซลล์ทันที (tag ที่เพิ่งติดใหม่ใน JST จะเข้ามาในรอบอัปเดตถัดไป 07:05 / 12:05 / 16:05 น.)</p>
      </div>
    </div>
  );
}
