-- Templates: audience (customer = Direct Sale / ลูกค้าเก่า, new_lead = แท็บลูกค้าใหม่) + usage for the /templates page
-- audience เป็นตัวกรองของเว็บเท่านั้น: dsales_enqueue_outreach / dsales_new_lead_send ไม่ตรวจ audience
set local lock_timeout = '3s';

alter table dsales.dsales_templates add column if not exists audience text[] not null default '{customer,new_lead}';
alter table dsales.dsales_templates drop constraint if exists dsales_templates_audience_chk;
alter table dsales.dsales_templates add constraint dsales_templates_audience_chk check (
  cardinality(audience) between 1 and 2
  and array_position(audience, null) is null
  and audience <@ array['customer', 'new_lead']::text[]
  and not (cardinality(audience) = 2 and audience[1] = audience[2])
);

create or replace function dsales.dsales_template_json(t dsales.dsales_templates) returns jsonb
language sql immutable set search_path = dsales, public as $$
  select jsonb_build_object('id', t.id, 'brand', t.brand, 'name', t.name, 'body', t.body, 'active', t.active,
                            'audience', to_jsonb(t.audience), 'updated_at', t.updated_at)
$$;
revoke all on function dsales.dsales_template_json(dsales.dsales_templates) from public, anon, authenticated;

drop function if exists dsales.dsales_templates_list(text);
create function dsales.dsales_templates_list(p_brand text default null, p_audience text default null) returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
declare v_admin boolean;
begin
  perform dsales.dsales_uid();
  if p_audience is not null and p_audience not in ('customer', 'new_lead') then raise exception 'invalid_audience'; end if;
  v_admin := dsales.dsales_is_admin();
  return coalesce((
    select jsonb_agg(dsales.dsales_template_json(t) order by t.brand, t.name)
    from dsales.dsales_templates t
    where (p_brand is null or t.brand = p_brand) and (t.active or v_admin)
      and (p_audience is null or p_audience = any (t.audience))
  ), '[]'::jsonb);
end $$;

drop function if exists dsales.dsales_template_save(uuid, text, text, text, boolean);
create function dsales.dsales_template_save(p_id uuid, p_brand text, p_name text, p_body text, p_active boolean, p_audience text[] default null)
returns jsonb language plpgsql security definer set search_path = dsales, public as $$
declare me uuid := dsales.dsales_uid(); t dsales.dsales_templates; v_aud text[];
begin
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  if coalesce(p_brand, '') not in ('bebeplay', 'hosttail') or nullif(btrim(coalesce(p_name, '')), '') is null
     or nullif(btrim(coalesce(p_body, '')), '') is null or length(btrim(p_name)) > 100 or length(btrim(p_body)) > 2000 then
    raise exception 'invalid_template';
  end if;
  if p_audience is not null then
    if array_position(p_audience, null) is not null or not (p_audience <@ array['customer', 'new_lead']::text[]) then
      raise exception 'invalid_template';
    end if;
    v_aud := array(select distinct a from unnest(p_audience) a order by a);
    if cardinality(v_aud) = 0 then raise exception 'invalid_template'; end if;
  end if;
  if p_id is null then
    insert into dsales.dsales_templates (brand, name, body, active, created_by, audience)
    values (p_brand, btrim(p_name), btrim(p_body), coalesce(p_active, true), me, coalesce(v_aud, array['customer', 'new_lead']))
    returning * into t;
  else
    update dsales.dsales_templates set brand = p_brand, name = btrim(p_name), body = btrim(p_body),
           active = coalesce(p_active, active), audience = coalesce(v_aud, audience), updated_at = now()
    where id = p_id returning * into t;
    if not found then raise exception 'not_found'; end if;
  end if;
  return dsales.dsales_template_json(t);
end $$;

-- จำนวนชุดที่ใช้ template (ทุก kind) + ใช้ล่าสุด — หน้า /templates (หัวหน้า)
create or replace function dsales.dsales_template_usage() returns jsonb
language plpgsql stable security definer set search_path = dsales, public as $$
begin
  perform dsales.dsales_uid();
  if not dsales.dsales_is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('template_id', u.template_id, 'batches', u.n, 'last_used_at', u.last_at) order by u.template_id)
    from (
      select b.template_id, count(*) as n, max(b.created_at) as last_at
      from dsales.dsales_outreach_batches b
      where b.template_id is not null
      group by b.template_id
    ) u
  ), '[]'::jsonb);
end $$;

revoke all on function dsales.dsales_templates_list(text, text), dsales.dsales_template_save(uuid, text, text, text, boolean, text[]),
  dsales.dsales_template_usage() from public, anon;
grant execute on function dsales.dsales_templates_list(text, text), dsales.dsales_template_save(uuid, text, text, text, boolean, text[]),
  dsales.dsales_template_usage() to authenticated;
