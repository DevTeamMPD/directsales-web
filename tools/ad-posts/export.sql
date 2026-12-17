-- ข้อมูลให้ AI ระบุหมวด › รุ่นของโพสต์โฆษณา (Task 6 แผน 2) — อ่านอย่างเดียว ไม่เขียนอะไร
-- รันผ่าน MCP execute_sql ทีละช่วง (:offset / :limit แทนด้วยตัวเลข) แล้วรวมเป็น tools/ad-posts/data/input.json (ไม่ commit)
-- ต่อโพสต์: ชื่อแอด, แคมเปญ/ชุดโฆษณาที่ใช้ชื่อแอดนี้ (ทุกแคมเปญ — ไม่ใช่แค่ที่จับคู่ได้), ข้อความแรก ๆ ของ 3 ห้องล่าสุด
-- (C: = ลูกค้า 2, A: = แอดมิน 2 ต่อห้อง; iim_messages.time เร็ว 7 ชม. จึงเผื่อ 12 ชม. ตัด 140 ตัวอักษร ปิดเลขยาว ≥ 6 หลัก) · เฉพาะโพสต์ที่ยังไม่ระบุ
select coalesce(jsonb_agg(row order by row->>'post_id'), '[]'::jsonb) as posts
from (
  select jsonb_build_object(
    'post_id', p.post_id,
    'ad_title', p.ad_title,
    'rooms', p.rooms,
    'campaigns', (
      select coalesce(jsonb_agg(distinct jsonb_build_object('campaign', c.name, 'adset', s.name)), '[]'::jsonb)
      from public.fb_ads_ads a
      left join public.fb_ads_campaigns c on c.id = a.campaign_id
      left join public.fb_ads_adsets s on s.id = a.adset_id
      where nullif(btrim(p.ad_title), '') is not null and lower(btrim(a.name)) = lower(btrim(p.ad_title))
    ),
    'chats', (
      select coalesce(jsonb_agg(ch.msgs), '[]'::jsonb)
      from (
        select (
          select coalesce(jsonb_agg((case m.dir when 'customer' then 'C: ' else 'A: ' end) || left(regexp_replace(m.text, '[0-9]{6,}', '###', 'g'), 140) order by m.id), '[]'::jsonb)
          from (
            select m.id, m.dir, m.text, row_number() over (partition by m.dir order by m.id) as n
            from public.iim_messages m
            where m.ms_id = r.ms_id and m.fmt = 'txt' and nullif(btrim(m.text), '') is not null
              and m.time >= r.first_at - interval '12 hours'
              -- ข้ามข้อความระบบ/คำทักทายของแอดมิน (มีชื่อลูกค้า ไม่บอกสินค้า)
              and m.text not ilike '%replied to an ad%' and m.text not ilike 'Messenger %'
              and not (m.dir <> 'customer' and m.text ~* '^\s*(สวัสดี|ยินดีต้อนรับ)')
          ) m
          where m.n <= 2
        ) as msgs
        from dsales.dsales_ad_post_rooms r
        where r.post_id = p.post_id
        order by r.last_at desc
        limit 3
      ) ch
      where jsonb_array_length(ch.msgs) > 0
    )
  ) as row
  from dsales.dsales_ad_posts p
  where p.segment_id is null
  order by p.post_id
  offset :offset limit :limit
) x;
