import type { Campaign } from '@/lib/api/types';
import { BRAND } from '@/lib/constants';

/** key เดียวกับ data-route ของ prototype */
export type RouteKey = 'leads' | 'mine' | 'pool' | 'rfm' | 'outreach' | 'campaign-bebeplay' | 'campaign-hosttail' | 'dashboard' | 'setup' | 'templates' | 'ad-posts';

const PATH_KEYS: Record<string, RouteKey> = {
  '/leads': 'leads', '/mine': 'mine', '/pool': 'pool', '/rfm': 'rfm', '/outreach': 'outreach', '/campaigns/bebeplay': 'campaign-bebeplay',
  '/campaigns/hosttail': 'campaign-hosttail', '/dashboard': 'dashboard', '/setup': 'setup', '/templates': 'templates', '/ad-posts': 'ad-posts',
};

const TITLES: Record<Exclude<RouteKey, 'campaign-bebeplay' | 'campaign-hosttail'>, [string, string]> = {
  leads: ['Direct Sale', 'ลูกค้าเก่า Direct Sale Lead'],
  mine: ['ลูกค้าของฉัน', ''],
  pool: ['ถังกลาง', ''],
  rfm: ['กลุ่มลูกค้า RFM', 'แตะกลุ่มในแผนที่เพื่อดูแนวทางและกรองรายชื่อ'],
  outreach: ['ส่งข้อความ', ''],
  dashboard: ['Dashboard', 'ภาพรวมทีม Direct Sale'],
  setup: ['ตั้งค่า', ''],
  templates: ['Template ข้อความ', 'ข้อความสำเร็จรูปที่ใช้ส่งผ่าน JST · เซลล์เห็นเฉพาะ template ที่เปิดใช้'],
  'ad-posts': ['โพสต์โฆษณา', 'ระบุสินค้า (หมวด › รุ่น) ของแต่ละโพสต์ ให้แท็บลูกค้าใหม่กรองตามสินค้าได้'],
};

export function routeKey(pathname: string | null): RouteKey {
  const p = (pathname || '/').replace(/\/+$/, '');
  return PATH_KEYS[p] ?? 'leads';
}

export function routeMeta(pathname: string | null, campaigns: ReadonlyArray<Pick<Campaign, 'brand'>>): { key: RouteKey; title: string; sub: string } {
  const key = routeKey(pathname);
  if (key === 'campaign-bebeplay' || key === 'campaign-hosttail') {
    const brand = key === 'campaign-bebeplay' ? 'bebeplay' : 'hosttail';
    return { key, title: `แคมเปญ ${BRAND[brand]}`, sub: `${campaigns.filter((c) => c.brand === brand).length} แคมเปญ` };
  }
  const [title, sub] = TITLES[key];
  return { key, title, sub };
}
