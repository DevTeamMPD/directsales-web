begin;
-- โพสต์โฆษณา + Product Segment + จับคู่แคมเปญ (20261215100000). Rolled back.
--  โพสต์ A 99900011100001_1 : ห้อง -9381 (2 ข้อความ ชื่อเปลี่ยน), -9382 (params escape เพี้ยน \\")
--  โพสต์ B 99900011100002_2 : ห้อง -9383, -9384 (ห้อง -9384 ทักก่อนแล้วค่อยกดแอดทีหลัง)
--  แอดใน fb_ads_* (ทดสอบ): 'ZZA คอก Homie' อยู่แคมเปญเดียว → name · 'ZZA แผ่นรองแมว' อยู่ 2 แคมเปญ, spend วันนี้แค่แคมเปญเดียว → spend
--                          วันอื่นไม่มี spend → ambiguous · 'ZZA คอกเก่า' ไม่มีใน fb_ads → none
create temp table _r (k text, v text) on commit drop;
do $$
declare v_admin uuid; v_rep uuid; v_ok boolean; r record; j jsonb; v_mid bigint; v_seg bigint; v_seg2 bigint; v_off bigint;
        A constant text := '99900011100001_1'; B constant text := '99900011100002_2';
        v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select user_id into v_rep from dsales.dsales_members where role <> 'admin' and active order by created_at limit 1;
  assert v_admin is not null and v_rep is not null, 'need an admin and a rep';

  -- seed
  assert (select count(*) from dsales.dsales_product_segments where active) >= 30, 'seeded segments';
  assert exists (select 1 from dsales.dsales_product_segments where category = 'Baby Fence (คอกกั้นเด็ก)' and model = 'Homie'), 'seed model';
  select id into v_seg from dsales.dsales_product_segments where category = 'Baby Fence (คอกกั้นเด็ก)' and model = 'Homie';
  select id into v_seg2 from dsales.dsales_product_segments where category = 'Pet Mat (แผ่นรองสัตว์เลี้ยง)' and model is null;

  -- แอดทดสอบใน fb_ads_*
  insert into public.fb_ads_campaigns (id, name) values ('zzc1', 'ZZA camp fence-homie'), ('zzc2', 'ZZA camp cat'), ('zzc3', 'ZZA camp other');
  insert into public.fb_ads_adsets (id, name, campaign_id) values ('zzs1', 'ZZA set 1', 'zzc1'), ('zzs2', 'ZZA set 2', 'zzc2'), ('zzs3', 'ZZA set 3', 'zzc3');
  insert into public.fb_ads_ads (id, name, adset_id, campaign_id) values
    ('zza1', 'ZZA คอก Homie', 'zzs1', 'zzc1'),
    ('zza2', 'ZZA แผ่นรองแมว', 'zzs2', 'zzc2'),
    ('zza3', ' zza แผ่นรองแมว ', 'zzs3', 'zzc3');
  insert into public.fb_ads_insights_daily (date, ad_id, spend) values (v_today, 'zza2', 120), (v_today, 'zza3', 0);

  -- จับคู่ (ภายใน)
  select * into r from dsales.dsales_fb_ad_match(' zza คอก homie', date '2000-01-01');
  assert r.match = 'name' and r.campaign_name = 'ZZA camp fence-homie' and r.adset_name = 'ZZA set 1' and r.fb_ad_id = 'zza1', format('name match, got %s', row_to_json(r));
  select * into r from dsales.dsales_fb_ad_match('ZZA แผ่นรองแมว', v_today);
  assert r.match = 'spend' and r.campaign_name = 'ZZA camp cat', format('spend match, got %s', row_to_json(r));
  select * into r from dsales.dsales_fb_ad_match('ZZA แผ่นรองแมว', date '2000-01-01');
  assert r.match = 'ambiguous' and r.campaign_name is null, format('ambiguous, got %s', row_to_json(r));
  select * into r from dsales.dsales_fb_ad_match('ZZA คอกเก่า', v_today);
  assert r.match = 'none' and r.campaign_name is null, format('none, got %s', row_to_json(r));
  select * into r from dsales.dsales_fb_ad_match(null, v_today);
  assert r.match = 'none', 'null title';

  -- เริ่มนับจากข้อความล่าสุดตอนนี้ (ไม่สแกนทั้งตาราง) แล้วใส่ข้อความทดสอบ id ถัดไป
  select coalesce(max(id), 0) into v_mid from public.iim_messages;
  insert into dsales.dsales_settings (key, value) values ('ad_posts_last_msg_id', to_jsonb(v_mid))
    on conflict (key) do update set value = excluded.value;
  insert into dsales.dsales_settings (key, value) values ('new_leads_refreshed_at', to_jsonb(now() - interval '1 minute'))
    on conflict (key) do update set value = excluded.value;
  insert into dsales.dsales_settings (key, value) values ('new_leads_last_msg_id', to_jsonb(v_mid))
    on conflict (key) do update set value = excluded.value;
  v_off := v_mid + 1000000;

  insert into public.iim_sessions (ms_id, customer, channel, page, tags, last_time, fetched_at) values
    (-9381, 'ZZA ลูกค้า 1', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9382, 'ZZA ลูกค้า 2', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9383, 'ZZA ลูกค้า 3', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now()),
    (-9384, 'ZZA ลูกค้า 4', 'Facebook', 'Bebeplayofficial', '[]', now() + interval '7 hours', now());
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (v_off + 1, -9381, now() - interval '3 days' + interval '7 hours', 'customer', 'system',
     '{"functionName":"open_ad","params":"{\"ad_title\":\"ZZA คอกเก่า\",\"post_id\":\"' || A || '\"}"}'),
    (v_off + 2, -9381, now() - interval '2 days' + interval '7 hours', 'customer', 'txt', 'สนใจคอกค่ะ'),
    (v_off + 3, -9382, now() - interval '1 day' + interval '7 hours', 'customer', 'system',
     '{"functionName":"open_ad","params":"{\\"ad_title\\":\\"ZZA คอก Homie\\",\\"post_id\\":\\"' || A || '\\",\\"video_url\\":\\"[link]\\"}"}'),
    (v_off + 4, -9382, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'ราคาเท่าไหร่'),
    (v_off + 5, -9383, now() - interval '1 day' + interval '7 hours', 'customer', 'system',
     '{"functionName":"open_ad","params":"{\"ad_title\":\"ZZA แผ่นรองแมว\",\"post_id\":\"' || B || '\"}"}'),
    (v_off + 6, -9383, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'มีสีอะไรบ้าง'),
    (v_off + 7, -9384, now() - interval '1 day' + interval '7 hours', 'customer', 'txt', 'สวัสดีค่ะ');

  -- refresh
  j := dsales.dsales_refresh_ad_posts();
  insert into _r values ('refresh1', j::text);
  assert (select rooms from dsales.dsales_ad_posts where post_id = A) = 2, 'post A has 2 rooms (incl. broken escape)';
  assert (select ad_title from dsales.dsales_ad_posts where post_id = A) = 'ZZA คอก Homie', 'latest ad title wins';
  assert (select rooms from dsales.dsales_ad_posts where post_id = B) = 1, 'post B 1 room';
  assert (select segment_id from dsales.dsales_ad_posts where post_id = A) is null, 'new post unset';
  j := dsales.dsales_refresh_ad_posts();
  assert (j ->> 'messages')::int = 0 and (j ->> 'upserted')::int = 0, format('second refresh reads nothing new, got %s', j);

  -- ข้อความโฆษณาซ้ำของห้องเดิม → ห้องไม่เพิ่ม · ห้องใหม่ → เพิ่ม
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (v_off + 8, -9383, now() + interval '7 hours', 'customer', 'system',
     '{"functionName":"open_ad","params":"{\"ad_title\":\"ZZA แผ่นรองแมว\",\"post_id\":\"' || B || '\"}"}');
  j := dsales.dsales_refresh_ad_posts();
  assert (select rooms from dsales.dsales_ad_posts where post_id = B) = 1, 'same room again does not add a room';
  insert into public.iim_messages (id, ms_id, time, dir, fmt, text) values
    (v_off + 9, -9384, now() + interval '7 hours', 'customer', 'system',
     '{"functionName":"open_ad","params":"{\"ad_title\":\"ZZA แผ่นรองแมว\",\"post_id\":\"' || B || '\"}"}');

  -- RPC (หัวหน้า)
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_refresh_ad_posts(); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'refresh not callable by authenticated';
  v_ok := false;
  begin perform dsales.dsales_fb_ad_match('x', v_today); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'match helper not callable by authenticated';
  v_ok := false;
  begin perform 1 from dsales.dsales_ad_posts limit 1; exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'ad_posts table not readable by authenticated';

  j := dsales.dsales_ad_post_set(A, v_seg);
  assert j ->> 'source' = 'manual' and j ->> 'model' = 'Homie', format('set, got %s', j);
  v_ok := false;
  begin perform dsales.dsales_ad_post_set('0000_0', v_seg); exception when others then v_ok := sqlerrm = 'not_found'; end;
  assert v_ok, 'not_found';

  -- รายการหมวด: เพิ่ม / ซ้ำ / ปิดใช้
  v_ok := false;
  begin perform dsales.dsales_product_segment_save(null, 'baby fence (คอกกั้นเด็ก)', 'homie'); exception when others then v_ok := sqlerrm = 'duplicate_segment'; end;
  assert v_ok, 'duplicate_segment (case-insensitive)';
  perform dsales.dsales_product_segment_save(v_seg2, 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', null, false);
  v_ok := false;
  begin perform dsales.dsales_ad_post_set(B, v_seg2); exception when others then v_ok := sqlerrm = 'invalid_segment'; end;
  assert v_ok, 'inactive segment cannot be picked';
  perform dsales.dsales_product_segment_save(v_seg2, 'Pet Mat (แผ่นรองสัตว์เลี้ยง)', null, true);
  j := dsales.dsales_ad_post_set(B, v_seg2);
  assert (select count(*) from dsales.dsales_product_segments_list() x where x.id = v_seg and x.posts >= 1) = 1, 'segments list counts posts';

  -- list โพสต์ + แคมเปญ
  assert (select count(*) from dsales.dsales_ad_posts_list('{"q":"ZZA"}')) = 2, 'search by title';
  assert (select count(*) from dsales.dsales_ad_posts_list(jsonb_build_object('q', 'ZZA', 'status', 'unset'))) = 0, 'unset filter';
  assert (select array_agg(x.post_id) from dsales.dsales_ad_posts_list(jsonb_build_object('q', 'ZZA', 'category', 'BABY FENCE (คอกกั้นเด็ก)')) x)
         = array[A], 'category filter';
  select * into r from dsales.dsales_ad_posts_list(jsonb_build_object('q', A)) x;
  assert r.ad_match = 'name' and r.campaign_name = 'ZZA camp fence-homie', format('post A campaign, got %s %s', r.ad_match, r.campaign_name);
  v_ok := false;
  begin perform dsales.dsales_ad_posts_list('{"status":"maybe"}'); exception when others then v_ok := sqlerrm = 'invalid_filter'; end;
  assert v_ok, 'invalid_filter';
  reset role;

  -- refresh ไม่ทับค่าที่ตั้ง + นับห้องใหม่ (-9384)
  j := dsales.dsales_refresh_ad_posts();
  select * into r from dsales.dsales_ad_posts where post_id = B;
  assert r.rooms = 2 and r.segment_id = v_seg2 and r.source = 'manual', format('refresh keeps manual values, got %s %s %s', r.rooms, r.segment_id, r.source);

  -- แท็บลูกค้าใหม่: หมวด › รุ่น + p_category + แคมเปญ last/first touch
  j := dsales.dsales_refresh_new_leads();
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  select * into r from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า 2', 50, 0) x;
  assert r.segment_category = 'Baby Fence (คอกกั้นเด็ก)' and r.segment_model = 'Homie', format('row segment, got %s %s', r.segment_category, r.segment_model);
  assert r.ad_match = 'name' and r.campaign_name = 'ZZA camp fence-homie' and r.adset_name = 'ZZA set 1', format('last touch, got %s %s', r.ad_match, r.campaign_name);
  assert r.first_ad_title = 'ZZA คอก Homie' and r.first_campaign_name = 'ZZA camp fence-homie', format('first touch, got %s %s', r.first_ad_title, r.first_campaign_name);
  select * into r from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า 4', 50, 0) x;
  assert r.ad_match = 'spend' and r.campaign_name = 'ZZA camp cat', format('spend same day, got %s %s', r.ad_match, r.campaign_name);
  assert (select array_agg(x.ms_id order by x.ms_id desc) from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า', 50, 0, null, null, 'baby fence (คอกกั้นเด็ก)') x)
         = array[-9381, -9382]::bigint[], 'p_category';
  assert (select count(*) from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า', 50, 0, null, null, 'none') x) = 0,
         'p_category none (all ZZA rooms have a set post now)';
  assert (select count(*) from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า', 50, 0, null, null)) = 4, 'old 8-argument call still works';
  assert (select max(x.total_count) from dsales.dsales_new_leads_list('all', null, null, 'ZZA ลูกค้า', 2, 0) x) = 4, 'total_count counts all rows, not the page';

  -- เซลล์: อ่านได้ ตั้งไม่ได้
  perform set_config('request.jwt.claims', json_build_object('sub', v_rep, 'role', 'authenticated')::text, true);
  assert (select count(*) from dsales.dsales_ad_posts_list('{"q":"ZZA"}')) = 2, 'rep can read';
  v_ok := false;
  begin perform dsales.dsales_ad_post_set(A, null); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot set';
  v_ok := false;
  begin perform dsales.dsales_product_segment_save(null, 'ZZA หมวด', null); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot save segments';
  reset role;
end $$;
select string_agg(k || '=' || v, ', ') || ' | OK 38_ad_posts' from _r;
rollback;
