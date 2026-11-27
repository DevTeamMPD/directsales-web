-- dsales: ตั้งค่า RFM จากหน้าเว็บ — ดูผลก่อนบันทึก + บันทึกแล้วคำนวณกลุ่มลูกค้าใหม่ (2026-11-27)
-- spec: docs/superpowers/specs/2026-11-26-rfm-page-design.md ข้อ 4.3 (preview / save), 5.4
-- 1) dsales_rfm_config_parse(p_segments) (ภายใน): ตรวจ + แปลง jsonb (รูปแบบเดียวกับ dsales_rfm_config_get) เป็นแถว
--    ผิด → invalid_rfm_config: not_array | type | fields | keys | range | text_length | template
--    input = แทนที่ทั้งชุด (full replace) ของทั้ง 10 กลุ่ม: ทุก element ต้องเป็น object ที่มีครบทุก field
--    (key, f_min, f_max, r_min, r_max, tone, behavior, action, template_bebeplay, template_hosttail, no_outreach —
--    ค่าเป็น null ได้) ขาด field = fields (กันไม่ให้ payload ไม่ครบล้าง Action Context เงียบ ๆ) · sort / fallback ส่งมาได้ ไม่ถูกใช้
--    ชนิด JSON เข้มงวด: key = string · f_min/f_max/r_min/r_max = number|null · tone/behavior/action/template_* = string|null · no_outreach = boolean|null
--    template ที่ปิดใช้งาน (inactive) ถูกรับโดยตั้งใจ (กลุ่มเก็บ template ที่ถูกปิดทีหลังได้)
--    Plan 3 ต้องตรวจแบรนด์ของ template ซ้ำตอนอ่าน — dsales_template_save เปลี่ยนแบรนด์ของ template ทีหลังได้
--    ลำดับ (sort_order), ชื่อกลุ่ม และกลุ่ม fallback (Lost) มาจากตาราง แก้ไม่ได้ · ช่วงที่ส่งมาให้ Lost ไม่ถูกใช้
-- 2) dsales_rfm_config_preview(p_segments) (หัวหน้า, ไม่เขียนข้อมูล): ต่อกลุ่ม n_now (กติกาปัจจุบัน = ค่าในคอลัมน์ rfm) /
--    n_after (กติกาที่ส่งมา) ของลูกค้าทั้งทีมที่มีกลุ่ม ไม่รวม CS-B2B = กลุ่มเดียวกับ dsales_rfm_map('team')
-- 3) dsales_rfm_config_save(p_segments) (หัวหน้า): ตรวจ → ล็อกตัวเดียวกับ refresh ฐานลูกค้า (ไม่รอ: cron กำลังรัน = rfm_busy)
--    → เขียนเฉพาะกลุ่มที่เปลี่ยน (updated_at / updated_by) → dsales_rfm_apply() → { config, moved }
--    moved = จำนวนแถวของ dsales_customer_base ที่ rfm เปลี่ยน ทุกแถว (รวมลูกค้า CS/B2B ที่ preview ไม่นับ)
-- Rollback: drop function dsales.dsales_rfm_config_save(jsonb), dsales.dsales_rfm_config_preview(jsonb), dsales.dsales_rfm_config_parse(jsonb);

-- 1)
create or replace function dsales.dsales_rfm_config_parse(p_segments jsonb)
returns table(key text, sort_order integer, is_fallback boolean, f_min integer, f_max integer, r_min integer, r_max integer,
              tone text, behavior text, action text, template_bebeplay uuid, template_hosttail uuid, no_outreach boolean)
language plpgsql stable security definer set search_path = dsales, public as $$
#variable_conflict use_column
declare
  v_total integer; v_keys integer; v_unknown integer; v_range integer; v_text integer; v_tpl integer;
begin
  if p_segments is null or jsonb_typeof(p_segments) <> 'array' then
    raise exception 'invalid_rfm_config: not_array';
  end if;
  if exists (select 1 from jsonb_array_elements(p_segments) e where jsonb_typeof(e) <> 'object') then
    raise exception 'invalid_rfm_config: type';
  end if;
  if exists (select 1 from jsonb_array_elements(p_segments) e
             where not (e ?& array['key', 'f_min', 'f_max', 'r_min', 'r_max', 'tone', 'behavior', 'action',
                                   'template_bebeplay', 'template_hosttail', 'no_outreach'])) then
    raise exception 'invalid_rfm_config: fields';
  end if;
  if exists (select 1 from jsonb_array_elements(p_segments) e
             where jsonb_typeof(e -> 'key') <> 'string'
                or jsonb_typeof(e -> 'f_min') not in ('number', 'null') or jsonb_typeof(e -> 'f_max') not in ('number', 'null')
                or jsonb_typeof(e -> 'r_min') not in ('number', 'null') or jsonb_typeof(e -> 'r_max') not in ('number', 'null')
                or jsonb_typeof(e -> 'tone') not in ('string', 'null') or jsonb_typeof(e -> 'behavior') not in ('string', 'null')
                or jsonb_typeof(e -> 'action') not in ('string', 'null')
                or jsonb_typeof(e -> 'template_bebeplay') not in ('string', 'null')
                or jsonb_typeof(e -> 'template_hosttail') not in ('string', 'null')
                or jsonb_typeof(e -> 'no_outreach') not in ('boolean', 'null')) then
    raise exception 'invalid_rfm_config: type';
  end if;
  begin
    select count(*), count(distinct j.key), count(*) filter (where s.key is null),
           count(*) filter (where s.key is not null and not s.is_fallback and (
             j.f_min is null or j.f_min < 1 or j.r_min is null or j.r_min < 0
             or (j.f_max is not null and j.f_max < j.f_min) or (j.r_max is not null and j.r_max < j.r_min))),
           count(*) filter (where char_length(btrim(coalesce(j.tone, ''), E' \t\r\n')) > 40
                               or char_length(btrim(coalesce(j.behavior, ''), E' \t\r\n')) > 500
                               or char_length(btrim(coalesce(j.action, ''), E' \t\r\n')) > 500),
           count(*) filter (where (j.template_bebeplay is not null and not exists (
                                     select 1 from dsales.dsales_templates t where t.id = j.template_bebeplay and t.brand = 'bebeplay'))
                               or (j.template_hosttail is not null and not exists (
                                     select 1 from dsales.dsales_templates t where t.id = j.template_hosttail and t.brand = 'hosttail')))
      into v_total, v_keys, v_unknown, v_range, v_text, v_tpl
    from jsonb_to_recordset(p_segments) as j(key text, f_min integer, f_max integer, r_min integer, r_max integer,
                                             tone text, behavior text, action text,
                                             template_bebeplay uuid, template_hosttail uuid, no_outreach boolean)
    left join dsales.dsales_rfm_segments s on s.key = j.key;
  exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value or datatype_mismatch then
    raise exception 'invalid_rfm_config: type';
  end;
  if v_unknown > 0 or v_keys <> v_total or v_total <> (select count(*) from dsales.dsales_rfm_segments) then
    raise exception 'invalid_rfm_config: keys';
  end if;
  if v_range > 0 then raise exception 'invalid_rfm_config: range'; end if;
  if v_text > 0 then raise exception 'invalid_rfm_config: text_length'; end if;
  if v_tpl > 0 then raise exception 'invalid_rfm_config: template'; end if;

  return query
  select s.key, s.sort_order, s.is_fallback,
         case when s.is_fallback then null else j.f_min end, case when s.is_fallback then null else j.f_max end,
         case when s.is_fallback then null else j.r_min end, case when s.is_fallback then null else j.r_max end,
         btrim(coalesce(j.tone, ''), E' \t\r\n'), btrim(coalesce(j.behavior, ''), E' \t\r\n'), btrim(coalesce(j.action, ''), E' \t\r\n'),
         j.template_bebeplay, j.template_hosttail, coalesce(j.no_outreach, false)
  from jsonb_to_recordset(p_segments) as j(key text, f_min integer, f_max integer, r_min integer, r_max integer,
                                           tone text, behavior text, action text,
                                           template_bebeplay uuid, template_hosttail uuid, no_outreach boolean)
  join dsales.dsales_rfm_segments s on s.key = j.key
  order by s.sort_order;
end $$;
revoke all on function dsales.dsales_rfm_config_parse(jsonb) from public, anon, authenticated;

-- 2)
create or replace function dsales.dsales_rfm_config_preview(p_segments jsonb)
returns table(segment text, n_now bigint, n_after bigint)
language plpgsql stable security definer set search_path = dsales, public as $$
begin
  perform dsales.dsales_uid();
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  perform 1 from dsales.dsales_rfm_config_parse(p_segments);   -- ค่าผิด = invalid_rfm_config แม้ไม่มีลูกค้าในขอบเขต
  return query
  with r as materialized (select * from dsales.dsales_rfm_config_parse(p_segments)),
  ex as (select coalesce(array_agg(x.phone), '{}') as phones from dsales.dsales_excluded_customers() x),
  b as (
    select b.rfm as before_key, b.order_count as o, greatest(b.dormant_days, 0) as d
    from dsales.dsales_customer_base b cross join ex
    where b.rfm is not null and not (b.phone_normalized = any (ex.phones))
  ),
  a as (
    select b.before_key,
           (select r.key from r
            where r.is_fallback
               or (b.o >= r.f_min and (r.f_max is null or b.o <= r.f_max) and b.d >= r.r_min and (r.r_max is null or b.d <= r.r_max))
            order by r.sort_order limit 1) as after_key
    from b
  )
  select s.key,
         (select count(*) from a where a.before_key = s.key),
         (select count(*) from a where a.after_key = s.key)
  from dsales.dsales_rfm_segments s
  order by s.sort_order;
end $$;
revoke all on function dsales.dsales_rfm_config_preview(jsonb) from public, anon;
grant execute on function dsales.dsales_rfm_config_preview(jsonb) to authenticated;

-- 3)
create or replace function dsales.dsales_rfm_config_save(p_segments jsonb) returns jsonb
language plpgsql security definer set search_path = dsales, public as $$
declare v_uid uuid := dsales.dsales_uid(); v_moved integer;
begin
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  perform 1 from dsales.dsales_rfm_config_parse(p_segments);   -- ค่าผิด = invalid_rfm_config แม้ cron กำลังรัน
  if not pg_try_advisory_xact_lock(hashtext('dsales_refresh_customer_base')) then
    raise exception 'rfm_busy';
  end if;
  update dsales.dsales_rfm_segments s
     set f_min = c.f_min, f_max = c.f_max, r_min = c.r_min, r_max = c.r_max,
         tone = c.tone, behavior = c.behavior, action = c.action,
         template_bebeplay = c.template_bebeplay, template_hosttail = c.template_hosttail, no_outreach = c.no_outreach,
         updated_at = now(), updated_by = v_uid
    from dsales.dsales_rfm_config_parse(p_segments) c
   where s.key = c.key
     and (s.f_min, s.f_max, s.r_min, s.r_max, s.tone, s.behavior, s.action, s.template_bebeplay, s.template_hosttail, s.no_outreach)
         is distinct from
         (c.f_min, c.f_max, c.r_min, c.r_max, c.tone, c.behavior, c.action, c.template_bebeplay, c.template_hosttail, c.no_outreach);
  v_moved := dsales.dsales_rfm_apply();
  return jsonb_build_object('config', dsales.dsales_rfm_config_get(), 'moved', v_moved);
end $$;
revoke all on function dsales.dsales_rfm_config_save(jsonb) from public, anon;
grant execute on function dsales.dsales_rfm_config_save(jsonb) to authenticated;
