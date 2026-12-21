begin;
-- dsales_lead_json คืน cdp = เบอร์อยู่ใน dsales_personas (สมาชิก CDP) — 20261221110000_dsales_lead_json_cdp. Rolled back.
-- (a) เบอร์ที่มี persona → cdp = true · (b) ไม่มี → false · (c) key เดิมครบ · (d) ลีดจริง 200 แถวตรงกับ dsales_personas
do $$
declare v_admin uuid; l dsales.dsales_leads; j jsonb; v_bad int;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  insert into dsales.dsales_personas (phone_normalized, member_id) values ('0899999961', gen_random_uuid());
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, created_by)
    values ('self', 'bebeplay', 'ทดสอบ CDP 1', '0899999961', '0899999961', v_admin) returning * into l;
  j := dsales.dsales_lead_json(l);
  assert j -> 'cdp' = 'true'::jsonb, format('cdp true, got %s', j -> 'cdp');
  assert j ?& array['id', 'name', 'phone', 'brand', 'owner', 'status', 'dsSince', 'ai', 'bills', 'total', 'lastBuy', 'orders', 'rfm', 'dormantDays', 'interactions'],
         format('existing keys kept, got %s', (select string_agg(k, ',') from jsonb_object_keys(j) k));
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, created_by)
    values ('self', 'bebeplay', 'ทดสอบ CDP 2', '0899999962', '0899999962', v_admin) returning * into l;
  j := dsales.dsales_lead_json(l);
  assert j -> 'cdp' = 'false'::jsonb, format('cdp false, got %s', j -> 'cdp');
  select count(*) into v_bad
  from (select x, dsales.dsales_lead_json(x) as lj from dsales.dsales_leads x order by x.created_at desc limit 200) t
  where (t.lj ->> 'cdp')::boolean is distinct from exists (select 1 from dsales.dsales_personas p where p.phone_normalized = (t.x).phone_normalized);
  assert v_bad = 0, format('cdp differs from dsales_personas on %s leads', v_bad);
end $$;
select 'OK 42_lead_json_cdp';
rollback;
