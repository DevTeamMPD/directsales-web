import type { Campaign } from '@/lib/api/types';
import { BRAND } from '@/lib/constants';

/** key เดียวกับ data-route ของ prototype */
export type RouteKey = 'leads' | 'mine' | 'pool' | 'rfm' | 'outreach' | 'campaign-bebeplay' | 'campaign-hosttail' | 'dashboard' | 'setup';

const PATH_KEYS: Record<string, RouteKey> = {
  '/leads': 'leads', '/mine': 'mine', '/pool': 'pool', '/rfm': 'rfm', '/rfm/settings': 'rfm', '/outreach': 'outreach', '/campaigns/bebeplay': 'campaign-bebeplay',
  '/campaigns/hosttail': 'campaign-hosttail', '/dashboard': 'dashboard', '/setup': 'setup',
};

const TITLES: Record<Exclude<RouteKey, 'campaign-bebeplay' | 'campaign-hosttail'>, [string, string]> = {
  leads: ['Direct Sale', 'ลูกค้าเก่า Direct Sale Lead'],
  mine: ['ลูกค้าของฉัน', ''],
  pool: ['ถังกลาง', ''],
  rfm: ['กลุ่มลูกค้า RFM', 'แตะกลุ่มในแผนที่เพื่อดูแนวทางและกรองรายชื่อ'],
  outreach: ['ส่งข้อความ', ''],
  dashboard: ['Dashboard', 'ภาพรวมทีม Direct Sale'],
  setup: ['ตั้งค่า', ''],
};

/** หน้าย่อยที่ใช้เมนูเดียวกับหน้าหลัก (key เดียวกัน) แต่มีหัวข้อของตัวเอง */
const SUB_TITLES: Record<string, [string, string]> = {
  '/rfm/settings': ['ตั้งค่า RFM', 'เกณฑ์และแนวทางของแต่ละกลุ่ม'],
};

const normPath = (pathname: string | null): string => (pathname || '/').replace(/\/+$/, '');

export function routeKey(pathname: string | null): RouteKey {
  return PATH_KEYS[normPath(pathname)] ?? 'leads';
}

export function routeMeta(pathname: string | null, campaigns: ReadonlyArray<Pick<Campaign, 'brand'>>): { key: RouteKey; title: string; sub: string } {
  const key = routeKey(pathname);
  const subPage = SUB_TITLES[normPath(pathname)];
  if (subPage) return { key, title: subPage[0], sub: subPage[1] };
  if (key === 'campaign-bebeplay' || key === 'campaign-hosttail') {
    const brand = key === 'campaign-bebeplay' ? 'bebeplay' : 'hosttail';
    return { key, title: `แคมเปญ ${BRAND[brand]}`, sub: `${campaigns.filter((c) => c.brand === brand).length} แคมเปญ` };
  }
  const [title, sub] = TITLES[key];
  return { key, title, sub };
}
