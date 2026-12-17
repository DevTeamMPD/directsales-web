'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { findWorkerRooms, getWorkerStatus, resetWorkerState, setWorkerPrimary, setWorkerSettings } from '@/lib/api/rpc';
import type { WorkerRoom, WorkerStatus } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import {
  canBePrimary, CLOUD_WORKER_ID, isWorkerOnline, lineCapText, roomLabel, stamp, standbyActive, testModeBanner, toggleRoom, validateSettings,
  workerBadge, workerForm, workerFormChanges, workerRole, type WorkerForm,
} from '@/lib/domain/outreach';
import { useActions, useAppState } from '@/lib/state/AppProvider';

const n = (v: number | string | null | undefined) => Number(v || 0).toLocaleString('th-TH');

/**
 * แท็บ Worker ส่งข้อความ (spec 2026-12-14 ข้อ 6): แถบโหมดทดสอบ → ตัวเลข 4 ช่อง → เครื่องที่ส่งข้อความ → ตั้งค่าการส่ง
 * สถานะ worker (ออนไลน์ = heartbeat < 3 นาที, state, session JST, ส่งชั่วโมงนี้, คิวรอ, error ล่าสุด)
 * และตั้งค่า (dsales_worker_settings_set): ระยะห่าง, เพดาน LINE ต่อเดือน, โหมดทดสอบ + ห้องทดสอบ (ค้นด้วย dsales_worker_find_rooms)
 */
export function WorkerPanel() {
  const { live, outreachDemo } = useAppState();
  const { toast, toastError, once, handleAuthError } = useActions();
  const [liveStatus, setLiveStatus] = useState<WorkerStatus | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<WorkerForm | null>(() => (!live && outreachDemo ? workerForm(outreachDemo.worker) : null));
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [rooms, setRooms] = useState<WorkerRoom[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyWorker, setBusyWorker] = useState('');
  const [busyKind, setBusyKind] = useState<'primary' | 'reset' | ''>('');
  /** worker ที่กดตั้งตัวหลักครั้งแรกแล้ว (รอกดยืนยัน) */
  const [armed, setArmed] = useState('');
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** worker_id → heartbeat_at ตอนกดเริ่มใหม่ · ล้างเมื่อ heartbeat เปลี่ยน */
  const [resetAt, setResetAt] = useState<ReadonlyMap<string, string | null>>(new Map());
  useEffect(() => () => {
    if (armTimer.current) clearTimeout(armTimer.current);
  }, []);
  // ป้ายของห้องที่เคยเห็นจากผลค้นหา (dsales_worker_status_get คืนแค่ ms_id ของห้องทดสอบ)
  const [known, setKnown] = useState<ReadonlyMap<number, WorkerRoom>>(() => new Map((outreachDemo?.rooms ?? []).map((r) => [r.ms_id, r])));

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getWorkerStatus().then(
      (s) => {
        if (!alive) return;
        setLiveStatus(s);
        setForm(workerForm(s));
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('โหลดสถานะ worker ไม่สำเร็จ: ' + errorMessage(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  const status = live ? liveStatus : outreachDemo?.worker ?? null;
  const covering = status ? standbyActive(status) : false;
  // หลังกด "เริ่มใหม่" แถวจะรอ heartbeat ใหม่ — โหลดสถานะซ้ำครั้งเดียวหลัง 70 วินาที (รอบ cron 1 นาที) ไม่ poll ตลอด
  const anyWaiting = live && !!liveStatus?.workers.some((w) => resetAt.has(w.worker_id) && resetAt.get(w.worker_id) === w.heartbeat_at);
  useEffect(() => {
    if (!anyWaiting) return;
    const t = setTimeout(() => {
      getWorkerStatus().then(setLiveStatus, () => {});
    }, 70_000);
    return () => clearTimeout(t);
  }, [anyWaiting]);

  async function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = q.trim();
    if (text.length < 2) {
      setRooms([]);
      return;
    }
    if (!live) {
      setRooms((outreachDemo?.rooms ?? []).filter((r) => (r.customer || '').toLowerCase().includes(text.toLowerCase())));
      return;
    }
    setSearching(true);
    try {
      const r = (await findWorkerRooms(text)) || [];
      setRooms(r);
      setKnown((m) => new Map([...m, ...r.map((x) => [x.ms_id, x] as const)]));
    } catch (e2) {
      toastError(e2);
    } finally {
      setSearching(false);
    }
  }

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const v = validateSettings(form);
    setFormErr(v ?? '');
    if (v) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('worker-settings', async () => {
      setSaving(true);
      try {
        const s = await setWorkerSettings({ interval: Number(form.interval), lineCap: Number(form.lineCap), testMode: form.testMode, testMsIds: form.testMsIds });
        setLiveStatus(s);
        setForm(workerForm(s));
        toast('บันทึกการตั้งค่า worker แล้ว');
      } catch (e2) {
        toastError(e2);
      } finally {
        setSaving(false);
      }
    });
  }

  function disarm() {
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = null;
    setArmed('');
  }

  /** ปุ่มของ worker แต่ละตัว: ตั้งตัวหลัก (กด 2 ครั้ง) / เริ่มใหม่ — ทั้งคู่คืนสถานะล่าสุด */
  async function workerAction(w: WorkerStatus['workers'][number], kind: 'primary' | 'reset') {
    const id = w.worker_id;
    if (kind === 'primary' && armed !== id) {
      disarm();
      setArmed(id);
      armTimer.current = setTimeout(() => setArmed(''), 5000);
      return;
    }
    disarm();
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once(`worker-act-${id}`, async () => {
      setBusyWorker(id);
      setBusyKind(kind);
      try {
        setLiveStatus(await (kind === 'primary' ? setWorkerPrimary(id) : resetWorkerState(id)));
        if (kind === 'reset') setResetAt((m) => new Map([...m, [id, w.heartbeat_at]]));
        toast(kind === 'primary' ? `ตั้ง ${id} เป็นตัวหลักแล้ว` : `เริ่ม ${id} ใหม่แล้ว — รอบถัดไปจะทำงานต่อ`);
      } catch (e2) {
        toastError(e2);
      } finally {
        setBusyWorker('');
        setBusyKind('');
      }
    });
  }

  const label = (id: number) => {
    const r = known.get(id);
    return r ? roomLabel(r) : `ห้อง ${id}`;
  };
  const banner = status ? testModeBanner(status, label) : null;
  const saved = status ? workerForm(status) : null;
  const changes = form && saved ? workerFormChanges(form, saved) : 0;

  return (
    <div className="wk" id="wk-panel">
      {err ? <div className="login-err">{err}</div> : null}
      {banner ? (
        <div className="warn wk-banner" id="wk-banner">
          {banner} <a href="#wk-test-box">ไปที่โหมดทดสอบ</a>
        </div>
      ) : null}
      {!status ? (
        <p className="help">{err ? '' : 'กำลังโหลดสถานะ worker…'}</p>
      ) : (
        <>
          <div className="wk-stats" id="wk-stats">
            <div className="wk-stat"><span className="sub">คิวรอ</span><b className="num">{n(status.queue.queued)}</b></div>
            <div className="wk-stat"><span className="sub">กำลังส่ง</span><b className="num">{n(status.queue.sending)}</b></div>
            <div className="wk-stat"><span className="sub">ส่งชั่วโมงนี้</span><b className="num">{n(status.queue.sent_last_hour)}</b></div>
            <div className="wk-stat"><span className="sub">LINE เดือนนี้</span><b className="num">{lineCapText(status.queue.line_sent_this_month, status.settings.line_monthly_cap)}</b></div>
          </div>
          <div className="panel">
            <div className="panel-h"><h2>เครื่องที่ส่งข้อความ</h2></div>
            <div className="panel-b">
              {status.workers.length ? (
                <div className="wk-workers">
                  {status.workers.map((w) => {
                    const on = isWorkerOnline(w);
                    const badge = workerBadge(w);
                    const role = workerRole(w, status.primary);
                    const waiting = resetAt.has(w.worker_id) && resetAt.get(w.worker_id) === w.heartbeat_at;
                    const canReset = w.worker_id === CLOUD_WORKER_ID && w.state === 'stopped' && !waiting;
                    const isArmed = armed === w.worker_id;
                    const canPrimary = canBePrimary(w, status.primary);
                    return (
                      <div key={w.worker_id} className={`wk-card${role === 'ตัวหลัก' ? ' primary' : ''}`} data-worker={w.worker_id}>
                        <div className="wk-card-h">
                          <span className={`wk-dot${on ? ' on' : ''}`} aria-hidden="true" />
                          <b>{w.worker_id}</b>
                          {role ? <span className="tag" data-role>{role}</span> : null}
                          <span className={`badge plain ${badge.cls}`}>{badge.text}</span>
                        </div>
                        <dl className="wk-facts">
                          <div><dt>ล่าสุด</dt><dd>{on ? 'ออนไลน์' : 'ออฟไลน์'} · {stamp(w.heartbeat_at)}</dd></div>
                          <div><dt>JST</dt><dd>{w.jst_session_ok ? 'เชื่อมต่อแล้ว' : 'ยังไม่ได้ล็อกอิน'}</dd></div>
                          <div><dt>ส่งชั่วโมงนี้</dt><dd className="num">{n(w.sent_last_hour)}</dd></div>
                          <div><dt>คิวรอ</dt><dd className="num">{n(w.queue_waiting)}</dd></div>
                        </dl>
                        {badge.hint ? <div className="sub bad">{badge.hint}</div> : null}
                        {w.last_error ? (
                          <details className="wk-err" open={!on}>
                            <summary>มี error ล่าสุด</summary>
                            <div className="sub bad">{w.last_error}</div>
                          </details>
                        ) : null}
                        {role === 'ตัวสำรอง' && covering ? <div className="sub">กำลังรับงานแทนตัวหลัก</div> : null}
                        {waiting ? <div className="sub">รอรอบถัดไป…</div> : null}
                        {role !== 'ตัวหลัก' && !on ? <div className="sub">ออฟไลน์ ตั้งเป็นตัวหลักไม่ได้</div> : null}
                        {canPrimary || canReset ? (
                          <div className="toolbar">
                            {canPrimary ? (
                              <button type="button" className="btn sm" data-act="primary" disabled={!!busyWorker}
                                aria-label={`ตั้ง ${w.worker_id} เป็นตัวหลัก`}
                                onClick={() => void workerAction(w, 'primary')}>
                                {busyWorker === w.worker_id && busyKind === 'primary' ? 'กำลังตั้ง…' : isArmed ? `ยืนยัน: ให้ ${w.worker_id} ส่งข้อความแทนตัวอื่น` : 'ตั้งเป็นตัวหลัก'}
                              </button>
                            ) : null}
                            {canReset ? (
                              <button type="button" className="btn sm" data-act="reset" disabled={!!busyWorker}
                                aria-label={`เริ่ม ${w.worker_id} ใหม่`}
                                onClick={() => void workerAction(w, 'reset')}>
                                {busyWorker === w.worker_id && busyKind === 'reset' ? 'กำลังเริ่มใหม่…' : 'เริ่มใหม่'}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty" style={{ padding: 24 }}>ยังไม่มี worker ส่ง heartbeat เข้ามา</div>
              )}
            </div>
          </div>
        </>
      )}
      {form ? (
        <div className="panel" id="wk-settings">
          <div className="panel-h"><h2>ตั้งค่าการส่ง</h2></div>
          <div className="panel-b wk-set">
            <form id="wk-form" className="form-grid" noValidate onSubmit={(e) => void onSave(e)}>
              <div className="field">
                <label htmlFor="wk-interval">ระยะห่างระหว่างข้อความ (วินาที)</label>
                <input className="input" id="wk-interval" type="number" min={5} max={3600} step={1} value={form.interval} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, interval: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="wk-cap">เพดาน LINE ต่อเดือน (0 = ไม่จำกัด)</label>
                <input className="input" id="wk-cap" type="number" min={0} step={1} value={form.lineCap} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, lineCap: e.target.value })} />
              </div>
            </form>
            <div className="wk-test-box" id="wk-test-box">
              <label className="switch">
                <input type="checkbox" id="wk-test" checked={form.testMode} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, testMode: e.target.checked })} />
                <span />
                โหมดทดสอบ (ส่งทุกข้อความไปห้องทดสอบแทนลูกค้าจริง)
              </label>
              <p className="help">ส่งทุกข้อความไปห้องทดสอบห้องแรก พร้อมคำนำหน้า [ทดสอบ → ชื่อลูกค้า]</p>
              <div>
                <div className="sub"><b>ห้องทดสอบ</b></div>
                {form.testMsIds.length ? (
                  <div className="toolbar" id="wk-rooms" style={{ marginTop: 6 }}>
                    {form.testMsIds.map((id) => (
                      <button key={id} type="button" className="chip active" data-room={id} title="กดเพื่อเอาออก" disabled={saving}
                        style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }} onClick={() => setForm((f) => f && { ...f, testMsIds: toggleRoom(f.testMsIds, id) })}>
                        {label(id)} ✕
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="help">ยังไม่ได้เลือกห้องทดสอบ — โหมดทดสอบจะไม่ส่งข้อความใด ๆ</p>
                )}
              </div>
              <form className="inline-form" id="wk-room-search" onSubmit={(e) => void onSearch(e)}>
                <input className="input" id="wk-room-q" type="search" placeholder="ค้นห้องทดสอบด้วยชื่อลูกค้าในแชต (อย่างน้อย 2 ตัวอักษร)" value={q} onChange={(e) => setQ(e.target.value)} />
                <button className="btn" disabled={searching}>{searching ? 'กำลังค้น…' : 'ค้นหา'}</button>
              </form>
              {rooms ? (
                rooms.length ? (
                  <div id="wk-room-results">
                    {rooms.map((r) => {
                      const on = form.testMsIds.includes(r.ms_id);
                      return (
                        <div key={r.ms_id} className="list-row" data-room-result={r.ms_id}>
                          <div>{roomLabel(r)}<div className="sub">ข้อความล่าสุด {stamp(r.last_time)}</div></div>
                          <button type="button" className={`btn sm${on ? ' danger' : ''}`} disabled={saving} onClick={() => setForm((f) => f && { ...f, testMsIds: toggleRoom(f.testMsIds, r.ms_id) })}>
                            {on ? 'เอาออก' : 'เพิ่ม'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="help">ไม่พบห้องที่ตรงกับคำค้น</p>
                )
              ) : null}
            </div>
            {formErr ? <div className="login-err">{formErr}</div> : null}
          </div>
          <div className="wk-foot">
            {changes ? <span className="sub" id="wk-dirty">ยังไม่ได้บันทึก {changes} รายการ</span> : null}
            <button className="btn primary" id="wk-save" form="wk-form" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า'}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
