import { upsertLead } from '@/lib/api/map';
import type {
  AdPostJson, Brand, Campaign, DemoCustomer, Lead, LeadJson, NewLeadDemoLogJson, NewLeadRowJson, OutreachDemo, ProductSegmentJson, Rep,
} from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG, type RfmSeg } from '@/lib/domain/rfm';
import { effectiveBrand, type BrandScope } from '@/lib/domain/brand';
import { effectiveViewAs } from '@/lib/domain/viewAs';
import { upsertRep } from '@/lib/domain/setup';

export type PeriodKey = 'all' | 'today' | '7d' | 'm0' | 'm1' | 'y0' | 'month' | 'year' | 'custom';
export interface Period { from: string; to: string; key: PeriodKey }

/** ตัวกรองที่คงค่าข้ามหน้า (prototype ui L27) + focusSearch (L616: โฟกัสช่องค้นหาถังหลัง "เลือกจากถัง" — หน้าแคมเปญแผน C ใช้) */
export interface UiFilters {
  q: string; status: string; camp: string; rep: string; selCamp: string | null;
  sort: 'due' | 'spend' | 'none'; period: Period; focusSearch: boolean;
  /** ตัวกรองสมาชิก CDP ของตารางลีด (P3) — แสดงเฉพาะล็อกอินจริง */
  cdp: 'all' | 'cdp' | 'non';
  /** อัตราค่าคอม (%) ของตาราง Dashboard — prototype state.commissionRate (ล็อกอินจริงไม่บันทึก หายเมื่อโหลดหน้าใหม่) */
  commissionRate: number;
}
export const initialUi: UiFilters = {
  q: '', status: 'all', camp: 'all', rep: 'all', selCamp: null, sort: 'due',
  period: { from: '', to: '', key: 'all' }, focusSearch: false, commissionRate: 0, cdp: 'all',
};

/**
 * ส่วนของ ui.pool (prototype L616) ที่คงค่าข้ามหน้า: แบรนด์ของถัง, คำค้น, หน้า, จำนวนลูกค้าทั้งแบรนด์ (นับครั้งเดียวต่อแบรนด์ = grandFor)
 * แถว/total/loading/err อยู่ใน state ของ PoolPanel ซึ่งโหลดใหม่ทุกครั้งที่ mount (= prototype ตั้ง ui.pool.loaded = false ใน renderCampaign)
 */
export interface PoolUi { brand: Brand | null; q: string; page: number; grand: number | null; grandFor: Brand | null }
export const initialPool: PoolUi = { brand: null, q: '', page: 0, grand: null, grandFor: null };

/** live = ข้อมูลจาก Supabase; false = โหมด fixture (อ่านแบบโหมดตัวอย่างของ prototype และไม่เรียก RPC ที่เขียนข้อมูล) */
export interface LoadedPayload {
  email: string; meId: string; isAdmin: boolean; live: boolean; reps: Rep[]; campaigns: Campaign[]; leads: Lead[];
  /** ลูกค้าของถัง/ตัวสร้างแคมเปญในโหมดตัวอย่าง — ล็อกอินจริง = [] (prototype loadLive L980) */
  customers: DemoCustomer[];
  today: string;
  /** กติกา + Action Context ของกลุ่ม RFM (dsales_rfm_config_get; โหลดไม่ได้/โหมด fixture = ค่าเริ่มต้นในโค้ด) */
  rfmConfig: RfmSeg[];
  /** ข้อมูลตัวอย่างของหน้าส่งข้อความ (template / ชุดที่ส่ง / worker) — โหมด fixture เท่านั้น ล็อกอินจริงไม่มี */
  outreachDemo?: OutreachDemo | null;
  /** ลูกค้าใหม่ตัวอย่างของแท็บ "ลูกค้าใหม่" ใน /mine — โหมด fixture เท่านั้น ล็อกอินจริงไม่มี */
  newLeadsDemo?: NewLeadRowJson[] | null;
  /** บันทึกการติดต่อตัวอย่างของแท็บ "ลูกค้าใหม่" (ทุกห้อง) — โหมด fixture เท่านั้น */
  newLeadLogsDemo?: NewLeadDemoLogJson[] | null;
  /** โพสต์โฆษณา + รายการหมวด › รุ่น ตัวอย่าง (/ad-posts, ตัวกรองหมวดของแท็บลูกค้าใหม่) — โหมด fixture เท่านั้น */
  adPostsDemo?: AdPostJson[] | null;
  productSegmentsDemo?: ProductSegmentJson[] | null;
}
/** expired = session หมดอายุระหว่างใช้งาน (ต้องล็อกอินใหม่) */
export type Phase = 'loading' | 'ready' | 'no-access' | 'inactive' | 'expired' | 'error';
/**
 * poolVersion เพิ่มทุกครั้งที่ถังลูกค้าต้องโหลดใหม่ (prototype ui.pool.loaded = false)
 * brand = แบรนด์ใหญ่ที่เลือกใน topbar (จำใน localStorage, 'all' เฉพาะหัวหน้า)
 * viewAs = หัวหน้ากำลังดู/ทำแทนเซลล์คนไหน (null = มุมมองทั้งทีม, จำใน localStorage dsales.viewAs)
 */
export interface AppState extends LoadedPayload {
  phase: Phase; error: string; ui: UiFilters; poolVersion: number; pool: PoolUi; brand: BrandScope; viewAs: string | null;
}

export const initialState: AppState = {
  phase: 'loading', error: '', email: '', meId: '', isAdmin: false, live: false, reps: [], campaigns: [], leads: [], customers: [], today: '',
  rfmConfig: [...DEFAULT_RFM_CONFIG],
  ui: initialUi, poolVersion: 0, pool: initialPool, brand: 'bebeplay', viewAs: null,
};

export type Action =
  | { type: 'loaded'; payload: LoadedPayload }
  | { type: 'noAccess'; email: string; inactive: boolean }
  | { type: 'failed'; error: string }
  | { type: 'sessionLost'; reason: 'expired' | 'inactive' }
  | { type: 'setToday'; today: string }
  | { type: 'upsertLead'; lead: LeadJson }
  | { type: 'patchLead'; id: string; patch: Partial<Lead> }
  | { type: 'removeLead'; id: string }
  | { type: 'upsertCampaign'; campaign: Campaign }
  | { type: 'upsertRep'; rep: Rep }
  | { type: 'setUi'; patch: Partial<UiFilters> }
  | { type: 'setPool'; patch: Partial<PoolUi> }
  | { type: 'invalidatePool' }
  /** โหมด fixture: บันทึก/ส่งข้อความของแท็บลูกค้าใหม่เขียนในหน่วยความจำ (แถว + บันทึก แทนทั้งชุด) */
  | { type: 'setNewLeadsDemo'; rows: NewLeadRowJson[]; logs: NewLeadDemoLogJson[] }
  /** ไม่อยู่ใน DATA_ACTIONS: ตั้งจาก localStorage ได้ก่อนโหลดข้อมูลเสร็จ */
  | { type: 'setBrand'; brand: BrandScope }
  /** ไม่อยู่ใน DATA_ACTIONS เช่นกัน · ตอน loaded ปรับตามสิทธิ์/รายชื่อทีม */
  | { type: 'setViewAs'; id: string | null };

const DATA_ACTIONS: ReadonlySet<Action['type']> = new Set<Action['type']>([
  'upsertLead', 'patchLead', 'removeLead', 'upsertCampaign', 'upsertRep', 'setUi', 'setPool', 'invalidatePool', 'setNewLeadsDemo',
]);

export function reducer(state: AppState, action: Action): AppState {
  // หลัง sessionLost/noAccess ห้ามมี action ที่ค้างอยู่ (เช่น RPC ที่ตอบกลับช้า) เติมข้อมูลกลับเข้ามา
  if (state.phase !== 'ready' && DATA_ACTIONS.has(action.type)) return state;
  switch (action.type) {
    case 'loaded':
      return {
        ...state, ...action.payload, phase: 'ready', error: '', brand: effectiveBrand(state.brand, action.payload.isAdmin),
        viewAs: effectiveViewAs(state.viewAs, action.payload.isAdmin, action.payload.reps, action.payload.meId),
      };
    case 'noAccess':
      return { ...initialState, phase: action.inactive ? 'inactive' : 'no-access', email: action.email, brand: state.brand };
    case 'failed':
      // หลังโหลดเสร็จ error ระหว่างใช้งานแสดงด้วย toast เท่านั้น (ห้ามแทนทั้ง Shell ด้วยการ์ด error)
      return state.phase === 'ready' ? state : { ...state, phase: 'error', error: action.error };
    case 'sessionLost':
      // ระหว่างใช้งาน: session หมดอายุ / ถูกปิดใช้งาน → ล้างข้อมูลลูกค้าทั้งหมดออกจากหน้า เหลือแค่การ์ด (คงอีเมลไว้แสดง)
      return state.phase === 'ready' ? { ...initialState, phase: action.reason, email: state.email, brand: state.brand } : state;
    case 'setToday':
      return action.today && action.today !== state.today ? { ...state, today: action.today } : state;
    case 'upsertLead':
      return { ...state, leads: upsertLead(state.leads, action.lead) };
    case 'patchLead':
      return { ...state, leads: state.leads.map((l) => (l.id === action.id ? { ...l, ...action.patch } : l)) };
    case 'removeLead':
      return { ...state, leads: state.leads.filter((l) => l.id !== action.id) };
    case 'upsertCampaign': {
      const exists = state.campaigns.some((c) => c.id === action.campaign.id);
      return {
        ...state,
        campaigns: exists ? state.campaigns.map((c) => (c.id === action.campaign.id ? action.campaign : c)) : [...state.campaigns, action.campaign],
      };
    }
    case 'upsertRep':
      return { ...state, reps: upsertRep(state.reps, action.rep, state.meId) };
    case 'setUi':
      return { ...state, ui: { ...state.ui, ...action.patch } };
    case 'setPool':
      return { ...state, pool: { ...state.pool, ...action.patch } };
    case 'invalidatePool':
      return { ...state, poolVersion: state.poolVersion + 1 };
    case 'setNewLeadsDemo':
      return { ...state, newLeadsDemo: action.rows, newLeadLogsDemo: action.logs };
    case 'setBrand':
      return { ...state, brand: action.brand };
    case 'setViewAs':
      return { ...state, viewAs: state.phase === 'ready' ? effectiveViewAs(action.id, state.isAdmin, state.reps, state.meId) : action.id };
  }
}
