import type { AiQuestionsJson } from '@/lib/domain/aiQuestions';
import type { WaitingMap } from '@/lib/domain/leadsWaiting';
import { AD_POSTS_PAGE, PAGE, type Brand, type ClaimMode, type Role } from '@/lib/constants';
import { normalizeSearchPhone } from '@/lib/phone';
import { db } from '@/lib/supabase/client';
import { RpcError } from './errors';
import { rowsTotal } from './map';
import type { LastSentJson } from '@/lib/domain/lastSent';
import type { RepeatInfoJson } from '@/lib/domain/repeat';
import type {
  ProductRow,
  BaseFilterJson, BatchDetail, BatchRow, CampaignRow, ChannelRowJson, ChatSessionJson, ContactType, EnqueueResult, JstTagRow, LeadJson, LeadStatus, MeRow,
  MemberJson, MemberTagsRow, NewCampaign, NewLeadCountsJson, NewLeadRowJson, NewLeadFollowJson, NewLeadLogJson, NewLeadPreviewRow, NewLeadSendResult, PoolRowJson, PreviewRow, PurchaseRowJson, RoomsForPhoneRow, TeamRow, Template, TemplateAudience, TemplateInput, TemplateUsage, WorkerRoom,
  WorkerSettingsInput, WorkerStatus, RfmMapRow, RfmSegJson, AdPostJson, ProductSegmentJson, PersonaJson,
} from './types';

type Result<T> = { data: T | null; error: { message: string; code?: string } | null; status?: number };

function unwrap<T>({ data, error, status }: Result<T>): T {
  if (error) throw new RpcError(error.message, { status, code: error.code });
  return data as T;
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  return unwrap<T>(await db().rpc(fn, args));
}

/* ---------- ตัวตน / ทีม ---------- */
export async function getMe(): Promise<MeRow | null> {
  const rows = await call<MeRow[]>('dsales_me');
  return rows?.[0] ?? null;
}
export const getTeam = () => call<TeamRow[]>('dsales_team');
export const addMember = (email: string, role: Role) => call<MemberJson>('dsales_add_member', { p_email: email.trim(), p_role: role });
export async function setMemberActive(userId: string, active: boolean): Promise<void> {
  await call<null>('dsales_set_member_active', { p_user: userId, p_active: active });
}
export const getJstAdminTags = () => call<JstTagRow[]>('dsales_jst_admin_tags');
export const getMemberTags = () => call<MemberTagsRow[]>('dsales_member_tags');
export const setMemberTags = (userId: string, tags: string[]) => call<string[]>('dsales_set_member_tags', { p_user: userId, p_tags: tags });

/* ---------- ลีด ---------- */
export const getMyLeads = (limit = 1000, offset = 0) => call<LeadJson[]>('dsales_my_leads', { p_limit: limit, p_offset: offset });
/** ห้องแชตของหลายเบอร์ (ลีดของฉัน; หัวหน้า = ทุกเบอร์) — ตัดซ้ำ/ว่าง แล้วส่งทีละ 100 เบอร์ (ขีดจำกัดของ RPC) */
export async function getRoomsForPhones(phones: ReadonlyArray<string>): Promise<RoomsForPhoneRow[]> {
  const uniq = [...new Set(phones.map((p) => p.trim()).filter(Boolean))];
  const out: RoomsForPhoneRow[] = [];
  for (let i = 0; i < uniq.length; i += 100) {
    out.push(...((await call<RoomsForPhoneRow[] | null>('dsales_rooms_for_phones', { p_phones: uniq.slice(i, i + 100) })) ?? []));
  }
  return out;
}
/** Persona จาก CDP ของเบอร์ (เซลล์ = ลีดของตัวเอง, หัวหน้า = ทุกเบอร์) · null = ไม่ใช่สมาชิก CDP / ไม่มีสิทธิ์ */
export const getPersona = (phone: string) => call<PersonaJson | null>('dsales_persona', { p_phone: phone.trim() });
export const claimLead = (leadId: string) => call<LeadJson>('dsales_claim_lead', { p_lead: leadId });
export const unclaimLead = (leadId: string) => call<LeadJson>('dsales_unclaim_lead', { p_lead: leadId });
export const assignLead = (leadId: string, userId: string) => call<LeadJson>('dsales_assign_lead', { p_lead: leadId, p_user: userId });
export const setNoCall = (leadId: string, on: boolean) => call<LeadJson>('dsales_set_nocall', { p_lead: leadId, p_on: on });
export interface LogInput {
  leadId: string; type: ContactType; result: string; note: string; status: LeadStatus;
  callback: string | null; interest: string; bills: string[]; amount: number | null;
}
export const logContact = (x: LogInput) =>
  call<LeadJson>('dsales_log', {
    p_lead: x.leadId, p_type: x.type, p_result: x.result, p_note: x.note, p_status: x.status,
    p_callback: x.callback, p_interest: x.interest, p_bills: x.bills, p_amount: x.amount,
  });

/* ---------- ลูกค้า / ถัง ---------- */
/** campaignId = จองจากการ์ดแคมเปญ (ลีดผูกแคมเปญ · campaign_closed / campaign_quota) */
/** campaignId = จองเข้าแคมเปญ · forUser = หัวหน้าจองให้เซลล์คนนั้น (โหมดดูในมุมมองเซลล์) */
export const claimCustomer = (phone: string, brand: Brand, campaignId?: string | null, forUser?: string | null) =>
  call<LeadJson>('dsales_claim_customer', {
    p_phone: phone, p_brand: brand, ...(campaignId ? { p_campaign: campaignId } : {}), ...(forUser ? { p_for: forUser } : {}),
  });
/** ย้อนสถานะที่ AI เปลี่ยน (หัวหน้าเท่านั้น) */
export const undoAiStatus = (leadId: string) => call<LeadJson>('dsales_ai_status_undo', { p_lead: leadId });
export const searchProducts = (q: string) => call<ProductRow[]>('dsales_product_search', { p_q: q.trim(), p_limit: 100 });
export async function getPoolGrandTotal(brand: Brand | null): Promise<number> {
  return rowsTotal(await call<PoolRowJson[]>('dsales_customer_pool_v3', { p_limit: 1, p_offset: 0, p_brand: brand || null }));
}
export interface PoolQuery { search?: string | null; limit?: number; offset?: number; brand?: Brand | null; from?: string | null; to?: string | null }
export const getCustomerPool = (q: PoolQuery) =>
  call<PoolRowJson[]>('dsales_customer_pool_v4', {
    p_search: q.search?.trim() || null, p_limit: q.limit ?? PAGE, p_offset: q.offset ?? 0, p_brand: q.brand || null,
    ...(q.from || q.to ? { p_from: q.from || null, p_to: q.to || null } : {}),
  });
export type BaseScope = 'mine' | 'pool' | 'team';
export const getBaseCustomers = (scope: BaseScope, q: Omit<PoolQuery, 'from' | 'to'> & { filters?: BaseFilterJson | null }) =>
  call<PoolRowJson[]>('dsales_base_customers', {
    p_scope: scope, p_search: normalizeSearchPhone(q.search ?? '') || null, p_limit: q.limit ?? PAGE, p_offset: q.offset ?? 0, p_brand: q.brand || null,
    p_filters: q.filters ?? {},
  });
/** จำนวนลูกค้าต่อกลุ่ม RFM ตามขอบเขต + แบรนด์ ('' = ยังไม่จัดกลุ่ม) */
export const getBaseSegmentCounts = (scope: BaseScope, brand: Brand | null, asUser?: string | null) =>
  call<Array<{ segment: string; n: number | string }>>('dsales_base_segment_counts', { p_scope: scope, p_brand: brand || null, ...(asUser ? { p_as: asUser } : {}) });
/** กติกา + Action Context ของกลุ่ม RFM (โหลดครั้งเดียวตอนเปิดแอป) */
export const getRfmConfig = () => call<RfmSegJson[]>('dsales_rfm_config_get');
/** จำนวนลูกค้าต่อกลุ่มของหน้า /rfm ตามขอบเขต + แบรนด์ ('' = ยังไม่มีกลุ่ม) */
export const getRfmMap = (scope: BaseScope, brand: Brand | null, asUser?: string | null) =>
  call<RfmMapRow[]>('dsales_rfm_map', { p_scope: scope, p_brand: brand || null, ...(asUser ? { p_as: asUser } : {}) });
export const getCustomerPurchases = (phone: string) => call<PurchaseRowJson[]>('dsales_customer_purchases', { p_phone: phone });
export const getCustomerChannels = (phone: string) => call<ChannelRowJson[]>('dsales_customer_channels', { p_phone: phone });
export const getCustomerChats = (phone: string, sinceIso: string | null) =>
  call<ChatSessionJson[]>('dsales_customer_chats', { p_phone: phone, p_since: sinceIso });

/* ---------- แคมเปญ (ตาราง) ---------- */
export async function listCampaigns(): Promise<CampaignRow[]> {
  return unwrap<CampaignRow[]>(await db().from('dsales_campaigns').select('*').order('created_at'));
}
export async function createCampaign(input: NewCampaign): Promise<CampaignRow> {
  return unwrap<CampaignRow>(await db().from('dsales_campaigns').insert(input).select().single());
}
export async function setCampaignClaimMode(id: string, mode: ClaimMode): Promise<void> {
  // RLS กรอง update ที่ไม่มีสิทธิ์เหลือ 0 แถวโดยไม่มี error (เช่น ถูกถอดจากหัวหน้าระหว่างใช้งาน) → ต้องตรวจจำนวนแถวเอง
  const rows = unwrap<{ id: string }[]>(await db().from('dsales_campaigns').update({ claim_mode: mode }).eq('id', id).select('id'));
  if (!rows?.length) throw new RpcError('forbidden');
}

/* ---------- ส่งข้อความผ่าน JST worker (outreach contract ข้อ 2) ---------- */
/** audience = กรอง template ที่ใช้กับกลุ่มนั้น (ไม่ส่ง = ทุกกลุ่ม) */
export const getTemplates = (brand: Brand | null, audience?: TemplateAudience) =>
  call<Template[]>('dsales_templates_list', { p_brand: brand || null, ...(audience ? { p_audience: audience } : {}) });
export const saveTemplate = (t: TemplateInput) =>
  call<Template>('dsales_template_save', {
    p_id: t.id, p_brand: t.brand, p_name: t.name.trim(), p_body: t.body, p_active: t.active, p_audience: t.audience, // ส่ง p_kind เฉพาะโปร: template ข้อความยังบันทึกได้กับ DB ที่ยังไม่มี 20261222150000 (ไม่ส่ง = สร้างเป็น message / แก้คงค่าเดิม)
    ...(t.kind === 'promo' ? { p_kind: 'promo' } : {}),
  });
export const getTemplateUsage = () => call<TemplateUsage[]>('dsales_template_usage', {});
/** forUser = หัวหน้าส่งในนามเซลล์คนนั้น (กติกาเหมือนเซลล์ส่งเอง, จองลูกค้าในถังให้เซลล์) */
export const previewOutreach = (phones: string[], templateId: string, forUser?: string | null) =>
  call<PreviewRow[]>('dsales_outreach_preview', { p_phones: phones, p_template: templateId, ...(forUser ? { p_for: forUser } : {}) });
export const enqueueOutreach = (phones: string[], templateId: string, forUser?: string | null) =>
  call<EnqueueResult>('dsales_enqueue_outreach', { p_phones: phones, p_template: templateId, ...(forUser ? { p_for: forUser } : {}) });
export const getOutreachBatches = (limit = PAGE, offset = 0) => call<BatchRow[]>('dsales_outreach_batches_mine', { p_limit: limit, p_offset: offset });
export const getOutreachBatch = (batchId: string) => call<BatchDetail>('dsales_outreach_batch', { p_batch: batchId });
export const cancelOutreach = (ids: string[]) => call<number>('dsales_outreach_cancel', { p_ids: ids });
export const getWorkerStatus = () => call<WorkerStatus>('dsales_worker_status_get', {});
export const setWorkerSettings = (x: WorkerSettingsInput) =>
  call<WorkerStatus>('dsales_worker_settings_set', { p_interval: x.interval, p_line_cap: x.lineCap, p_test_mode: x.testMode, p_test_ms_ids: x.testMsIds });
export const findWorkerRooms = (query: string) => call<WorkerRoom[]>('dsales_worker_find_rooms', { p_query: query.trim() });
/** หัวหน้า: ตั้ง worker ตัวหลัก (ตัวอื่นเป็นตัวสำรอง) */
export const setWorkerPrimary = (workerId: string) => call<WorkerStatus>('dsales_worker_primary_set', { p_worker: workerId });
/** หัวหน้า: ล้างสถานะของ worker บน Vercel ที่หยุด (แทนการรีสตาร์ท) */
export const resetWorkerState = (workerId: string) => call<WorkerStatus>('dsales_worker_state_reset', { p_worker: workerId });

/* ---------- ลูกค้าใหม่ ---------- */
/** owner: 'me' | 'all' | 'none' | uuid ของเซลล์ (หัวหน้า) — ดู ownerParam ใน lib/domain/newLeads.ts */
/** stage: '' | 'hot' | 'warm' | 'cold' | 'none' · follow: '' | 'todo' | 'today' | 'closed' — ส่งตามชื่อ ('' = null) */
/** category: '' = ทุกหมวด (ไม่ส่ง p_category) · ชื่อหมวด · 'none' = ยังไม่ระบุ/ไม่ได้มาจากโฆษณา */
export const getNewLeads = (o: {
  owner: string; brand: string | null; window: string; stage: string; follow: string; category?: string; search: string; offset: number;
}) =>
  call<NewLeadRowJson[]>('dsales_new_leads_list', {
    p_owner: o.owner, p_brand: o.brand || null, p_window: o.window || null, p_search: o.search.trim() || null, p_limit: PAGE, p_offset: o.offset,
    p_stage: o.stage || null, p_follow: o.follow || null, ...(o.category ? { p_category: o.category } : {}),
  });
export async function getNewLeadCounts(owner: string, brand: string | null): Promise<NewLeadCountsJson | null> {
  const rows = await call<NewLeadCountsJson[]>('dsales_new_leads_counts', { p_owner: owner, p_brand: brand || null });
  return rows?.[0] ?? null;
}
/**
 * บันทึกการติดต่อของห้องลูกค้าใหม่ (ไม่ใช่ dsales_log — ไม่เข้า Direct Sale / ค่าคอม) · closedAt null = วันนี้ (เวลาไทย) ฝั่ง SQL
 * บันทึกซ้ำบนห้องที่ won แล้ว: bills / closedAt / amount ที่เป็น null = คงค่าเดิม
 */
export interface NewLeadLogInput {
  msId: string; type: ContactType; result: string; note: string; status: LeadStatus;
  callback: string | null; interest: string; bills: string[] | null; amount: number | null; closedAt: string | null;
}
/** forUser = หัวหน้าบันทึกในนามเซลล์คนนั้น (view-as) */
export const logNewLead = (x: NewLeadLogInput, forUser?: string | null) =>
  call<NewLeadFollowJson>('dsales_new_lead_log', {
    p_ms: Number(x.msId), p_type: x.type, p_result: x.result, p_note: x.note, p_status: x.status, p_callback: x.callback,
    p_interest: x.interest, p_bills: x.bills, p_amount: x.amount, p_closed_at: x.closedAt, ...(forUser ? { p_for: forUser } : {}),
  });
export const getNewLeadHistory = (msId: string) => call<NewLeadLogJson[]>('dsales_new_lead_history', { p_ms: Number(msId) });
/** ข้อความที่พิมพ์ชนะ template (template id ใช้ตรวจแบรนด์ + เก็บใน batch) · ข้อความว่าง = null */
const newLeadSendArgs = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) => ({
  p_ms: msIds.map(Number), p_template: templateId || null, p_text: text.trim() || null, ...(forUser ? { p_for: forUser } : {}),
});
export const previewNewLeadSend = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) =>
  call<NewLeadPreviewRow[]>('dsales_new_lead_send_preview', newLeadSendArgs(msIds, templateId, text, forUser));
export const sendNewLeads = (msIds: string[], templateId: string | null, text: string, forUser?: string | null) =>
  call<NewLeadSendResult>('dsales_new_lead_send', newLeadSendArgs(msIds, templateId, text, forUser));

/* ---------- โพสต์โฆษณา + Product Segment (หัวหน้าแก้ได้, สมาชิกอ่านได้) ---------- */
/** status: '' | 'unset' | 'set' · category: ชื่อหมวด ('' = ทุกหมวด) — ค่าว่างไม่ส่ง */
export const getAdPosts = (o: { status: string; category: string; q: string; offset: number }) =>
  call<AdPostJson[]>('dsales_ad_posts_list', {
    p_filters: {
      ...(o.status ? { status: o.status } : {}), ...(o.category ? { category: o.category } : {}), ...(o.q.trim() ? { q: o.q.trim() } : {}),
      limit: AD_POSTS_PAGE, offset: o.offset,
    },
  });
/** segmentId null = ล้าง */
export const setAdPost = (postId: string, segmentId: string | null) =>
  call<{ post_id: string; segment_id: number | null }>('dsales_ad_post_set', { p_post_id: postId, p_segment_id: segmentId == null ? null : Number(segmentId) });
export const getProductSegments = () => call<ProductSegmentJson[]>('dsales_product_segments_list');
/** id null = เพิ่มใหม่ · model '' = ทั้งหมวด · คืน id */
export const saveProductSegment = (x: { id: string | null; category: string; model: string; active: boolean }) =>
  call<number>('dsales_product_segment_save', {
    p_id: x.id == null ? null : Number(x.id), p_category: x.category.trim(), p_model: x.model.trim() || null, p_active: x.active,
  });

/** AI ร่างหลายคน: ส่งข้อความที่เซลล์ตรวจแล้วเข้าคิว JST worker (ข้อความรายคน) · forUser = หัวหน้าส่งในนามเซลล์ */
export const sendAiDrafts = (items: Array<{ lead: string; text: string; offer?: string; promo?: string }>, forUser?: string | null) =>
  call<{ batches: string[]; queued: number; skipped: Array<{ lead: string; reason: string }> }>('dsales_ai_draft_send', {
    p_items: items, ...(forUser ? { p_for: forUser } : {}),
  });

/** รายการถึงรอบซื้อซ้ำ (แถวรูปแบบเดียวกับ dsales_base_customers + repeat) · limit 0 = เฉพาะจำนวน */
export const getRepeatDue = (scope: BaseScope, brand: Brand | null, asUser?: string | null, limit = 100) =>
  call<{ counts: Partial<Record<'total' | 'over' | 'today' | 'soon', number | string>>; rows: Array<PoolRowJson & { repeat: RepeatInfoJson }> }>('dsales_repeat_due', {
    p_scope: scope, p_brand: brand || null, p_limit: limit, ...(asUser ? { p_as: asUser } : {}),
  });

/** ข้อความล่าสุดที่ระบบส่งจริงของลีด (≤ 100 ลีด/ครั้ง): สิ่งที่ AI เสนอ + วันที่ลูกค้าตอบ */
export const getLeadsLastSent = (leadIds: string[]) => call<Record<string, LastSentJson>>('dsales_leads_last_sent', { p_leads: leadIds });

/* ---------- แท็บ "รอเซลล์ตอบ": คำถามที่ AI ตอบจากข้อมูลไม่ได้ ---------- */
export const getAiQuestions = (asUser: string | null, status: 'open' | 'answered') =>
  call<AiQuestionsJson>('dsales_ai_questions_list', { p_as: asUser, p_status: status });
/** เซลล์พิมพ์คำตอบ (dismiss = true: ไม่ต้องตอบ) */
export const answerAiQuestion = (id: string, answer: string | null, dismiss = false) =>
  call<{ id: string; leadId: string }>('dsales_ai_question_answer', { p_id: id, p_answer: answer, p_dismiss: dismiss });

/** ลีดที่ข้อความล่าสุดในห้องแชตเป็นของลูกค้า ยังไม่มีแอดมินตอบ (แท็บ "ลูกค้ารอคำตอบ") */
export const getLeadsWaiting = (asUser: string | null) => call<WaitingMap>('dsales_leads_waiting', { p_as: asUser });
