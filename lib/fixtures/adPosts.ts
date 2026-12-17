import type { AdPostJson, NewLeadRowJson, ProductSegmentJson } from '@/lib/api/types';

// โหมด fixture ของโพสต์โฆษณา + Product Segment: รายการหมวด › รุ่น = seed ของ migration 20261215100000 (id ตามลำดับ)
// โพสต์ตัวอย่างสร้างจากห้องลูกค้าใหม่ตัวอย่างที่มาจากโฆษณา (fixtureNewLeads) — หมวด/แคมเปญอยู่ในแถวนั้นแล้ว

export const FIXTURE_SEGMENTS: ReadonlyArray<ProductSegmentJson> = [
  { id: 1, category: 'Baby Fence (คอกกั้นเด็ก)', model: null, sort_order: 10, active: true, posts: 0 },
  { id: 2, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Homie', sort_order: 11, active: true, posts: 0 },
  { id: 3, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'HugBear', sort_order: 12, active: true, posts: 0 },
  { id: 4, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'HugBear-Robin Bird', sort_order: 13, active: true, posts: 0 },
  { id: 5, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Octopus', sort_order: 14, active: true, posts: 0 },
  { id: 6, category: 'Baby Fence (คอกกั้นเด็ก)', model: 'Baby Steps 4in1', sort_order: 15, active: true, posts: 0 },
  { id: 7, category: 'Baby Toy (ของเล่นเด็กเล็ก)', model: null, sort_order: 20, active: true, posts: 0 },
  { id: 8, category: 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', model: null, sort_order: 30, active: true, posts: 0 },
  { id: 9, category: 'Custom playground', model: null, sort_order: 40, active: true, posts: 0 },
  { id: 10, category: 'Pet Fence (คอกสัตว์เลี้ยง)', model: null, sort_order: 50, active: true, posts: 0 },
  { id: 11, category: 'Baby Chair (เก้าอี้สำหรับเด็ก)', model: null, sort_order: 60, active: true, posts: 0 },
  { id: 12, category: 'Bedding (ที่นอนเด็ก)', model: null, sort_order: 70, active: true, posts: 0 },
  { id: 13, category: 'Baby Accessories (อุปกรณ์ของใช้สำหรับเด็ก)', model: null, sort_order: 80, active: true, posts: 0 },
  { id: 14, category: 'Playmat (ที่นอน เสื่อรองคลาน)', model: null, sort_order: 90, active: true, posts: 0 },
  { id: 15, category: 'Tableware (อุปกรณ์ทานอาหาร)', model: null, sort_order: 100, active: true, posts: 0 },
  { id: 16, category: 'Safety (อุปกรณ์ความปลอดภัย)', model: null, sort_order: 110, active: true, posts: 0 },
  { id: 17, category: 'Pet Food (อาหารสัตว์เลี้ยง)', model: null, sort_order: 120, active: true, posts: 0 },
  { id: 18, category: 'Baby Bed (เตียงนอนเด็ก)', model: null, sort_order: 130, active: true, posts: 0 },
  { id: 19, category: 'Pet Furniture (เฟอร์นิเจอร์สัตว์เลี้ยง)', model: null, sort_order: 140, active: true, posts: 0 },
  { id: 20, category: 'Baby Bath (อุปกรณ์ในห้องน้ำ)', model: null, sort_order: 150, active: true, posts: 0 },
  { id: 21, category: 'Baby Furniture (เฟอร์นิเจอร์เด็ก)', model: null, sort_order: 160, active: true, posts: 0 },
  { id: 22, category: 'Playspace', model: null, sort_order: 170, active: true, posts: 0 },
  { id: 23, category: 'Baby Snack (อาหารเด็กและทารก)', model: null, sort_order: 180, active: true, posts: 0 },
  { id: 24, category: 'Pet Feeders (อุปกรณ์ให้อาหาร)', model: null, sort_order: 190, active: true, posts: 0 },
  { id: 25, category: 'Maternity (อุปกรณ์สำหรับแม่)', model: null, sort_order: 200, active: true, posts: 0 },
  { id: 26, category: 'Playyard (ของเล่นสนาม)', model: null, sort_order: 210, active: true, posts: 0 },
  { id: 27, category: 'Baby Stroller (รถเข็นสำหรับเด็ก)', model: null, sort_order: 220, active: true, posts: 0 },
  { id: 28, category: 'Pet Bathroom (ห้องน้ำสัตว์เลี้ยง)', model: null, sort_order: 230, active: true, posts: 0 },
  { id: 29, category: 'Pet Accessories (อุปกรณ์สัตว์เลี้ยง)', model: null, sort_order: 240, active: true, posts: 0 },
  { id: 30, category: 'Slip mat (แผ่นกันลื่น)', model: null, sort_order: 250, active: true, posts: 0 },
  { id: 31, category: 'Cat Litter (ทรายแมว)', model: null, sort_order: 260, active: true, posts: 0 },
  { id: 32, category: 'Pet Bedsheet (ผ้าปูที่นอนสัตว์เลี้ยง)', model: null, sort_order: 270, active: true, posts: 0 },
  { id: 33, category: 'Pet Care Products (ผลิตภัณฑ์ดูแลสัตว์เลี้ยง)', model: null, sort_order: 280, active: true, posts: 0 },
  { id: 34, category: 'Pet Toy (ของเล่นสัตว์เลี้ยง)', model: null, sort_order: 290, active: true, posts: 0 },
  { id: 35, category: 'Pet Stroller (รถเข็นสัตว์เลี้ยง)', model: null, sort_order: 300, active: true, posts: 0 },
  { id: 36, category: 'Hygiene Product (ผลิตภัณฑ์ทำความสะอาดเด็ก)', model: null, sort_order: 310, active: true, posts: 0 },
];

/** โพสต์ละ 1 แถวจากห้องที่มี post_id · posts ของหมวดนับจากโพสต์เหล่านี้ */
export function fixtureAdPosts(rows: ReadonlyArray<NewLeadRowJson>): { posts: AdPostJson[]; segments: ProductSegmentJson[] } {
  const posts = rows.filter((r) => r.post_id).map((r, i): AdPostJson => {
    const seg = FIXTURE_SEGMENTS.find((s) => s.category === r.segment_category && (s.model ?? null) === (r.segment_model ?? null)) ?? null;
    return {
      post_id: `${r.page === 'Host Tail' ? '1018' : '1012'}_${r.post_id}`, ad_title: r.ad_title, first_seen: r.first_customer_at, last_seen: r.last_customer_at,
      rooms: 3 + ((i * 7) % 11), segment_id: seg ? seg.id : null, category: seg ? seg.category : null, model: seg ? seg.model : null,
      source: seg ? (i % 2 ? 'ai' : 'manual') : null, ai_note: seg && i % 2 ? 'ชื่อแคมเปญมีชื่อรุ่น' : null,
      updated_by_name: seg && !(i % 2) ? 'Dev MPD' : null, updated_at: seg ? r.last_customer_at : null,
      ad_match: r.ad_match ?? 'none', fb_ad_id: r.campaign_name ? `2385${i}` : null, adset_name: r.adset_name ?? null, campaign_name: r.campaign_name ?? null,
      total_count: 0,
    };
  });
  const segments = FIXTURE_SEGMENTS.map((s) => ({ ...s, posts: posts.filter((p) => p.segment_id === s.id).length }));
  return { posts, segments };
}
