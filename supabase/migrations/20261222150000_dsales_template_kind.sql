-- Template โปรโมชั่น: แยก template เป็น 2 ชนิด — 'message' (ข้อความทั่วไป) / 'promo' (โปรโมชั่นที่ AI ใช้เสนอลูกค้า)
-- 1) dsales_templates.kind (ค่าเริ่ม 'message') · template เดิมที่ข้อความมี "ส่วนลด … N%" ตั้งเป็น 'promo'
-- 2) dsales_template_json คืน kind · dsales_template_save(..., p_kind default null) (null = สร้างใหม่เป็น message / แก้คงค่าเดิม)
--    เว็บเวอร์ชันเดิมที่ไม่ส่ง p_kind ยังเรียกได้ · template โปรยังเลือกส่งใน popup ส่งข้อความได้เหมือนเดิม (kind เป็นการจัดกลุ่ม)
-- 3) dsales_ai_draft_promos(p_lead): โปรที่เปิดใช้ของแบรนด์เดียวกับลีด (≤ 5, ใหม่สุดก่อน) ให้ AI ร่างข้อความ — สิทธิ์เหมือน dsales_ai_draft_context
-- apply/rollback ล้มเพราะ lock timeout = รันใหม่ได้เลย
-- Rollback: drop function dsales.dsales_ai_draft_promos(uuid); drop function dsales.dsales_template_save(uuid, text, text, text, boolean, text[], text);
--   คืน dsales_template_save / dsales_template_json จาก 20261217100000; alter table dsales.dsales_templates drop column kind;
set local lock_timeout = '3s';
alter table dsales.dsales_templates add column if not exists kind text not null default 'message';
alter table dsales.dsales_templates drop constraint if exists dsales_templates_kind_check;
alter table dsales.dsales_templates add constraint dsales_templates_kind_check check (kind in ('message', 'promo'));
update dsales.dsales_templates set kind = 'promo' where kind = 'message' and body ~ 'ส่วนลด[^\n]{0,30}\d+\s*%';

create or replace function dsales.dsales_template_json(t dsales.dsales_templates) returns jsonb
language sql immutable set search_path = dsales, public as $$
  select jsonb_build_object('id', t.id, 'brand', t.brand, 'name', t.name, 'body', t.body, 'active', t.active,
                            'audience', to_jsonb(t.audience), 'kind', t.kind, 'updated_at', t.updated_at)
$$;

drop function if exists dsales.dsales_template_save(uuid, text, text, text, boolean, text[]);
create function dsales.dsales_template_save(p_id uuid, p_brand text, p_name text, p_body text, p_active boolean,
                                            p_audience text[] default null, p_kind text default null)
returns jsonb language plpgsql security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_uid(); t dsales.dsales_templates; v_aud text[];
begin
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  if coalesce(p_brand, '') not in ('bebeplay', 'hosttail') or nullif(btrim(coalesce(p_name, '')), '') is null
     or nullif(btrim(coalesce(p_body, '')), '') is null or length(btrim(p_name)) > 100 or length(btrim(p_body)) > 2000 then
    raise exception 'invalid_template';
  end if;
  if p_kind is not null and p_kind not in ('message', 'promo') then raise exception 'invalid_template'; end if;
  if p_audience is not null then
    if array_position(p_audience, null) is not null or not (p_audience <@ array['customer', 'new_lead']::text[]) then
      raise exception 'invalid_template';
    end if;
    v_aud := array(select distinct a from unnest(p_audience) a order by a);
    if cardinality(v_aud) = 0 then raise exception 'invalid_template'; end if;
  end if;
  if p_id is null then
    insert into dsales.dsales_templates (brand, name, body, active, created_by, audience, kind)
    values (p_brand, btrim(p_name), btrim(p_body), coalesce(p_active, true), me, coalesce(v_aud, array['customer', 'new_lead']), coalesce(p_kind, 'message'))
    returning * into t;
  else
    update dsales.dsales_templates set brand = p_brand, name = btrim(p_name), body = btrim(p_body),
           active = coalesce(p_active, active), audience = coalesce(v_aud, audience), kind = coalesce(p_kind, kind), updated_at = now()
    where id = p_id returning * into t;
    if not found then raise exception 'not_found'; end if;
  end if;
  return dsales.dsales_template_json(t);
end $$;
revoke all on function dsales.dsales_template_save(uuid, text, text, text, boolean, text[], text) from public, anon;
grant execute on function dsales.dsales_template_save(uuid, text, text, text, boolean, text[], text) to authenticated;

create or replace function dsales.dsales_ai_draft_promos(p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_uid(); l dsales.dsales_leads;
begin
  select * into l from dsales.dsales_leads where id = p_lead;
  if not found then raise exception 'not_found'; end if;
  if not dsales.dsales_is_admin() and l.owner_id is distinct from me then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', left(t.name, 100), 'body', left(t.body, 1200)) order by t.updated_at desc)
    from (select name, body, updated_at from dsales.dsales_templates
          where brand = l.brand and active and kind = 'promo' and 'customer' = any(audience) order by updated_at desc limit 5) t), '[]'::jsonb);
end $$;
revoke all on function dsales.dsales_ai_draft_promos(uuid) from public, anon;
grant execute on function dsales.dsales_ai_draft_promos(uuid) to authenticated;
