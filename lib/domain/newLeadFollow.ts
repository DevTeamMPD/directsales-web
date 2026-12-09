import type { NewLeadLogInput } from '@/lib/api/rpc';
import type {
  ContactType, LeadStatus, NewLeadDemoLogJson, NewLeadLogJson, NewLeadPreviewRow, NewLeadRowJson, NewLeadSendResult, NewLeadSendSkip, Rep, Template,
} from '@/lib/api/types';
import { STATUS, type Brand } from '@/lib/constants';
import { fmtDT, localStamp, nowStamp } from '@/lib/format';
import { LOG_RESULTS, splitBills } from './log';
import type { NewLead } from './newLeads';
import { renderTemplate } from './outreach';

// ติดตามลูกค้าใหม่: ฟอร์มบันทึก, ตัวอย่าง/ผลส่ง, ช่องเลือก, ประวัติ และการเขียนในหน่วยความจำของโหมด fixture
// spec docs/superpowers/specs/2026-12-04-new-leads-follow-up-design.md ข้อ 3, 5, 6 — กติกาเดียวกับ dsales_new_lead_log / _send_plan

/* ---------- ฟอร์มบันทึก ---------- */
export type NlLogStatus = Exclude<LeadStatus, 'new'>;
/** สถานะหลังบันทึก: ชุดเดียวกับ Direct Sale (ไม่มีห้ามโทร/คัดออก — ห้องลูกค้าใหม่ไม่มีเบอร์และไม่ได้จอง) */
export const NL_STATUS_OPTIONS: ReadonlyArray<[NlLogStatus, string]> = (Object.keys(STATUS) as LeadStatus[])
  .filter((k): k is NlLogStatus => k !== 'new')
  .map((k): [NlLogStatus, string] => [k, STATUS[k]]);

export interface NlLogForm {
  type: ContactType; result: string; status: NlLogStatus; callback: string; interest: string; bills: string; amount: string; closed: string; note: string;
}
export type NlLogField = 'callback' | 'note' | 'amount';

/** ค่าเริ่ม: ใหม่ (หรือ won ที่ยังค้างในหน้า) → กำลังติดตาม · วันนัดเดิมที่ยังไม่ผ่าน · สินค้าที่สนใจเดิม · วันที่ปิด = วันนี้ */
export function initialNlLogForm(l: Pick<NewLead, 'followStatus' | 'callbackDate' | 'interest'>, type: ContactType, today: string): NlLogForm {
  return {
    type, result: LOG_RESULTS[type][0],
    status: l.followStatus === 'new' || l.followStatus === 'won' ? 'following' : l.followStatus,
    callback: l.callbackDate && l.callbackDate >= today ? l.callbackDate : '',
    interest: l.interest ?? '', bills: '', amount: '', closed: today, note: '',
  };
}

/** ตรวจก่อนบันทึก (ลำดับเดียวกับ RPC): วันนัด → หมายเหตุของ "ไม่สนใจ" → ยอดติดลบ · บิล/ยอดของปิดการขายไม่บังคับ */
export function validateNlLog(f: NlLogForm, today: string): { msg: string; field: NlLogField } | null {
  if (f.status === 'callback' && !f.callback) return { msg: 'เลือกวันที่นัดติดต่อก่อนบันทึก', field: 'callback' };
  if (f.status === 'callback' && f.callback < today) return { msg: 'วันที่นัดติดต่อต้องไม่ย้อนหลัง', field: 'callback' };
  if (f.status === 'lost' && !f.note.trim()) return { msg: 'ใส่เหตุผลในหมายเหตุก่อนบันทึก', field: 'note' };
  if (f.status === 'won' && f.amount.trim() && !(Number(f.amount) >= 0)) return { msg: 'ยอดที่ปิดได้ต้องเป็นตัวเลขไม่ติดลบ', field: 'amount' };
  return null;
}

/**
 * ฟอร์ม → อาร์กิวเมนต์ dsales_new_lead_log (ข้อมูลปิดการขายส่งเฉพาะสถานะ won · ช่องบิลว่าง = null ให้ DB คงบิลเดิมของห้องที่ won แล้ว)
 * prev = สถานะของห้องตอนเปิดฟอร์ม + วันนี้ (ค่าเริ่มของวันที่ปิด): ห้องที่ won อยู่แล้วและวันที่ปิดยังเป็นค่าเริ่ม → closedAt null ให้ DB คงวันที่ปิดเดิม
 */
export function buildNlLog(f: NlLogForm, msId: string, prev?: { followStatus: LeadStatus; today: string }): NewLeadLogInput {
  const won = f.status === 'won';
  const bills = won ? splitBills(f.bills) : [];
  const keepClosed = prev?.followStatus === 'won' && f.closed === prev.today;
  return {
    msId, type: f.type, result: f.result, note: f.note.trim(), status: f.status,
    callback: f.status === 'callback' ? f.callback : null, interest: f.interest.trim(),
    bills: won && !bills.length ? null : bills, amount: won && f.amount.trim() ? Number(f.amount) : null,
    closedAt: won && !keepClosed ? f.closed || null : null,
  };
}

export const nlLogDoneText = (status: LeadStatus): string => (status === 'won' ? 'ปิดการขายแล้ว ห้องนี้ออกจากรายการลูกค้าใหม่' : 'บันทึกแล้ว');

/** "ติดต่อล่าสุด: ชื่อเซลล์ · เวลา" ('' = ยังไม่เคยติดต่อ) */
export const lastContactText = (l: Pick<NewLead, 'lastContactAt' | 'lastRepName'>): string =>
  l.lastContactAt ? `ติดต่อล่าสุด: ${l.lastRepName ? `${l.lastRepName} · ` : ''}${fmtDT(l.lastContactAt)}` : '';

/* ---------- ส่งข้อความ ---------- */
export const NL_SKIP_TEXT: Readonly<Record<NewLeadSendSkip, string>> = {
  not_found: 'ไม่อยู่ในรายการลูกค้าใหม่แล้ว',
  not_owner: 'ไม่ใช่ห้องของคุณ',
  closed: 'ปิดการขายแล้ว',
  wrong_brand: 'template คนละแบรนด์กับเพจของห้องนี้',
  already_queued: 'มีข้อความรอส่งอยู่แล้ว',
  no_room: 'ไม่พบห้องแชตใน JST',
  window_closed: 'เลยกรอบส่งของ Meta (ลูกค้าทักเกิน 7 วัน)',
};
export const nlSkipText = (s: string | null | undefined): string =>
  s && Object.prototype.hasOwnProperty.call(NL_SKIP_TEXT, s) ? NL_SKIP_TEXT[s as NewLeadSendSkip] : s ? 'ส่งไม่ได้' : '';
export const splitNlPreview = (rows: ReadonlyArray<NewLeadPreviewRow>): { send: NewLeadPreviewRow[]; skip: NewLeadPreviewRow[] } =>
  ({ send: rows.filter((r) => !r.skip), skip: rows.filter((r) => !!r.skip) });
export function nlSendDoneText(r: Pick<NewLeadSendResult, 'queued' | 'skipped'>): string {
  const n = r.skipped?.length ?? 0;
  return `เข้าคิวส่งข้อความ ${r.queued.toLocaleString('th-TH')} ห้อง${n ? ` · ข้าม ${n.toLocaleString('th-TH')} ห้อง` : ''}`;
}
export const NL_TEMPLATE_HELP = 'ตัวแปร: {ชื่อ} = ชื่อแชต · {ร้าน} = ชื่อเพจ · {โฆษณา} = ชื่อโฆษณาที่ลูกค้ากดมา · {สินค้าล่าสุด} ว่างเสมอสำหรับลูกค้าใหม่';
/** แบรนด์เริ่มต้นของรายการ template = แบรนด์ที่ห้องที่เลือกมีมากที่สุด (เท่ากัน/ไม่มี = Bebeplay) */
export function nlDefaultBrand(leads: ReadonlyArray<Pick<NewLead, 'brand'>>): Brand {
  let bebe = 0, host = 0;
  for (const l of leads) {
    if (l.brand === 'bebeplay') bebe += 1;
    else if (l.brand === 'hosttail') host += 1;
  }
  return host > bebe ? 'hosttail' : 'bebeplay';
}

/* ---------- ประวัติ ---------- */
/** byName = หัวหน้าที่บันทึกแทน (null = เซลล์บันทึกเอง) · worker = แถวที่ worker ส่ง (มี outreach_id) · at = เวลาไทย */
export interface NlLogEntry {
  id: string; type: ContactType; result: string; note: string; statusAfter: LeadStatus; due: string | null;
  repName: string; byName: string | null; worker: boolean; at: string;
}
export const mapNlLog = (r: NewLeadLogJson): NlLogEntry => ({
  id: r.id, type: r.type, result: r.result ?? '', note: r.note ?? '', statusAfter: r.status_after, due: r.due,
  repName: r.rep_name ?? '', byName: r.logged_by ? (r.logged_by_name ?? '') : null, worker: !!r.outreach_id,
  at: localStamp(r.created_at) ?? r.created_at,
});

/* ---------- ช่องเลือก (key = ms_id) ---------- */
export type NlSelection = ReadonlyMap<string, NewLead>;
export function nlToggle(sel: NlSelection, l: NewLead): Map<string, NewLead> {
  const next = new Map(sel);
  if (next.has(l.msId)) next.delete(l.msId);
  else next.set(l.msId, l);
  return next;
}
export function nlSetPage(sel: NlSelection, rows: ReadonlyArray<NewLead>, on: boolean): Map<string, NewLead> {
  const next = new Map(sel);
  for (const r of rows) {
    if (on) next.set(r.msId, r);
    else next.delete(r.msId);
  }
  return next;
}
export function nlPageCheck(sel: NlSelection, rows: ReadonlyArray<Pick<NewLead, 'msId'>>): 'all' | 'some' | 'none' {
  const n = rows.filter((r) => sel.has(r.msId)).length;
  return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
}

/* ---------- โหมด fixture: เขียนในหน่วยความจำ ---------- */
export interface NlWho { repId: string; repName: string; byId: string | null; byName: string | null; at: string }
/** ผู้บันทึกแบบ dsales_new_lead_log: view-as → เซลล์คนนั้น · ไม่ใช่ → เจ้าของห้อง (ไม่มี = ตัวเอง) · byId = ตัวเองเมื่อไม่ใช่ rep */
export function nlWho(o: { ownerId: string | null; meId: string; forUser: string | null; reps: ReadonlyArray<Rep>; at: string }): NlWho {
  const repId = o.forUser ?? o.ownerId ?? o.meId;
  const name = (id: string) => o.reps.find((r) => r.id === id)?.name ?? '';
  const byId = repId !== o.meId ? o.meId : null;
  return { repId, repName: name(repId), byId, byName: byId ? name(byId) : null, at: o.at };
}
/** เวลาตอนนี้บน "วันนี้" ของ fixture (ISO) — บันทึกใหม่ต่อจากบันทึกตัวอย่างที่อิงวันนี้ของ fixture */
export const demoNowIso = (today: string, now: Date = new Date()): string => new Date(`${nowStamp(now, today)}:00+07:00`).toISOString();

export function demoNewLeadLog(
  rows: ReadonlyArray<NewLeadRowJson>, logs: ReadonlyArray<NewLeadDemoLogJson>, x: NewLeadLogInput, who: NlWho,
): { rows: NewLeadRowJson[]; logs: NewLeadDemoLogJson[] } {
  const due = x.status === 'callback' ? x.callback : null;
  const out = rows.map((r) => (String(r.ms_id) !== x.msId ? r : {
    ...r, follow_status: x.status, callback_date: due, interest: x.interest.trim() || r.interest || null,
    last_contact_at: who.at, last_rep_name: who.repName || null,
  }));
  const log: NewLeadDemoLogJson = {
    id: `demo-log-${logs.length + 1}`, ms_id: x.msId, type: x.type, result: x.result.trim() || null, note: x.note.trim() || null,
    status_after: x.status, due, rep_id: who.repId, rep_name: who.repName || null, logged_by: who.byId, logged_by_name: who.byName,
    outreach_id: null, created_at: who.at,
  };
  return { rows: out, logs: [...logs, log] };
}

export function demoNewLeadHistory(logs: ReadonlyArray<NewLeadDemoLogJson>, msId: string): NewLeadLogJson[] {
  return logs.filter((g) => g.ms_id === msId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * ตัวอย่างก่อนส่งแบบ dsales_new_lead_send_plan (ไม่มี no_room: ห้องตัวอย่างมีห้องแชตทุกห้อง)
 * "ตอนนี้" = เที่ยงของวันนี้ของ fixture (เวลาอ้างอิงเดียวกับ fixtureNewLeads) · any = หัวหน้าที่ไม่ได้ดูในมุมมองเซลล์ · admin = ผู้ใช้เป็นหัวหน้า
 */
export function demoNewLeadPreview(
  rows: ReadonlyArray<NewLeadRowJson>, ids: ReadonlyArray<string>,
  o: { template: Template | null; text: string; actor: string; any: boolean; admin: boolean; today: string; windowHours?: number },
): NewLeadPreviewRow[] {
  const body = o.text.trim() || o.template?.body || '';
  const now = Date.parse(`${o.today}T12:00:00+07:00`);
  const win = (o.windowHours ?? 168) * 3600_000;
  const out = [...new Set(ids)].map((id): NewLeadPreviewRow => {
    const r = rows.find((x) => String(x.ms_id) === id);
    let skip: NewLeadSendSkip | null = null;
    if (!r) skip = 'not_found';
    else if (!o.any && r.owner_id !== o.actor) skip = 'not_owner';
    else if (r.follow_status === 'won') skip = 'closed';
    else if (o.template && r.brand !== o.template.brand) skip = 'wrong_brand';
    else if (r.queued) skip = 'already_queued';
    else if ((r.channel === 'Facebook' || r.channel === 'Instagram') && Date.parse(r.last_customer_at) < now - win) skip = 'window_closed';
    // ห้องที่ไม่มีสิทธิ์เห็น: คืนแค่ ms_id + skip (เซลล์ได้ not_owner แทน not_found — ไม่บอกว่าห้องมีอยู่หรือไม่)
    if (!o.any && (skip === 'not_found' || skip === 'not_owner')) {
      return {
        ms_id: Number(id), name: null, brand: null, page: null, provider: null, chat_name: null, message: null,
        skip: skip === 'not_found' && o.admin ? 'not_found' : 'not_owner',
      };
    }
    return {
      ms_id: Number(id), name: r?.name ?? null, brand: r?.brand ?? null, page: r?.page ?? null, provider: r?.channel ?? null, chat_name: r?.name ?? null,
      message: r && !skip ? renderTemplate(body, { name: r.name, shop: r.page, ad: r.ad_title }).text : null, skip,
    };
  });
  return out.sort((a, b) => Number(!!a.skip) - Number(!!b.skip) || Number(a.ms_id) - Number(b.ms_id));
}

/** ส่งในโหมด fixture: ห้องที่ส่งได้ = "รอส่ง" · ข้ามเรียงตาม ms_id แบบ dsales_new_lead_send */
export function demoNewLeadSend(
  rows: ReadonlyArray<NewLeadRowJson>, preview: ReadonlyArray<NewLeadPreviewRow>,
): { rows: NewLeadRowJson[]; result: NewLeadSendResult } {
  const send = new Set(preview.filter((p) => !p.skip).map((p) => String(p.ms_id)));
  const skipped = preview.filter((p) => !!p.skip).sort((a, b) => Number(a.ms_id) - Number(b.ms_id))
    .map((p) => ({ ms_id: Number(p.ms_id), reason: p.skip as NewLeadSendSkip }));
  return {
    rows: rows.map((r) => (send.has(String(r.ms_id)) ? { ...r, queued: true } : r)),
    result: { batch_id: send.size ? 'demo-batch' : null, queued: send.size, skipped },
  };
}
