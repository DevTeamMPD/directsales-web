begin;
-- RFM settings (20261127100000): dsales_rfm_config_parse (internal), dsales_rfm_config_preview, dsales_rfm_config_save. Rolled back.
-- Do not run near the cron times 07:05 / 12:05 / 16:05 Bangkok (save takes the refresh lock -> rfm_busy).
-- Not tested here: rfm_busy (advisory locks are re-entrant inside one session, so the test cannot hold the refresh lock against itself).
create temp table _r (k text, v text) on commit drop;
create temp table _p (segment text, n_after bigint) on commit drop;
grant all on _r, _p to authenticated;
-- returns 'accepted' or the error text of a preview with this input
create function pg_temp.rfm_try(p jsonb) returns text language plpgsql as $f$
begin
  perform dsales.dsales_rfm_config_preview(p);
  return 'accepted';
exception when others then
  return sqlerrm;
end $f$;
-- cfg with the fields of one group replaced
create function pg_temp.rfm_set(cfg jsonb, k text, patch jsonb) returns jsonb language sql as $f$
  select jsonb_agg(case when e ->> 'key' = k then e || patch else e end order by (e ->> 'sort')::int) from jsonb_array_elements(cfg) e
$f$;
do $$
declare
  v_admin uuid; v_sales uuid; v_tpl_b uuid; v_tpl_h uuid; cfg jsonb; c2 jsonb; c3 jsonb; res jsonb; v_ok boolean; v_bad bigint;
  v_sum_now bigint; v_sum_after bigint; v_exp_all bigint; v_exp_team bigint; v_md5 text; t0 timestamptz; v_moved int; v_txt text;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_sales from auth.users where id not in (select user_id from dsales.dsales_members) limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_sales, 'sales', 'Test Sales', true);
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('bebeplay', 'ทดสอบ RFM', 'สวัสดี {ชื่อ}', v_admin) returning id into v_tpl_b;
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('hosttail', 'ทดสอบ RFM', 'สวัสดี {ชื่อ}', v_admin) returning id into v_tpl_h;
  select md5(string_agg(s::text, '|' order by s.key)) into v_md5 from dsales.dsales_rfm_segments s;
  -- customers the Warm 31-45 / Cold 46-90 change must move: one order, 46-60 days dormant, in Warm today
  select count(*) into v_exp_all from dsales.dsales_customer_base b
  where b.order_count = 1 and greatest(b.dormant_days, 0) between 46 and 60 and b.rfm = 'Warm';
  select count(*) into v_exp_team from dsales.dsales_customer_base b
  where b.order_count = 1 and greatest(b.dormant_days, 0) between 46 and 60 and b.rfm = 'Warm'
    and not exists (select 1 from dsales.dsales_excluded_customers() x where x.phone = b.phone_normalized);
  assert v_exp_team > 0, 'no Warm customers 46-60 days dormant in the team: the move cannot be proven on this data';
  insert into _r values ('exp_all', v_exp_all::text);

  -- (a) sales: forbidden · parse is internal
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  cfg := dsales.dsales_rfm_config_get();
  v_ok := false;
  begin perform dsales.dsales_rfm_config_preview(cfg); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'preview: sales -> forbidden';
  v_ok := false;
  begin perform dsales.dsales_rfm_config_save(cfg); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'save: sales -> forbidden';
  v_ok := false;
  begin perform dsales.dsales_rfm_config_parse(cfg); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'parse is internal';

  -- (b) manager: preview of the current rules = now · now = the team map · nothing written
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert (select count(*) from dsales.dsales_rfm_config_preview(cfg)) = 10, 'one row per group';
  assert (select array_agg(segment order by ord) from dsales.dsales_rfm_config_preview(cfg) with ordinality as p(segment, n_now, n_after, ord))
       = (select array_agg(e ->> 'key' order by (e ->> 'sort')::int) from jsonb_array_elements(cfg) e), 'rows in rule order';
  select count(*) filter (where n_now <> n_after) into v_bad from dsales.dsales_rfm_config_preview(cfg);
  assert v_bad = 0, format('preview of the current rules must equal now (%s groups differ)', v_bad);
  select count(*) into v_bad
  from dsales.dsales_rfm_config_preview(cfg) p
  full join (select m.segment, m.n from dsales.dsales_rfm_map('team', null) m where m.segment <> '') m on m.segment = p.segment
  where p.n_now is distinct from coalesce(m.n, 0) or p.segment is null;
  assert v_bad = 0, format('preview now must equal the team map (%s groups differ)', v_bad);

  -- (c) Warm 31–45, Cold 46–90: preview moves customers from Warm to Cold, never drops anybody
  c2 := pg_temp.rfm_set(pg_temp.rfm_set(cfg, 'Warm', '{"r_max": 45}'), 'Cold', '{"r_min": 46}');
  select sum(n_now), sum(n_after) into v_sum_now, v_sum_after from dsales.dsales_rfm_config_preview(c2);
  assert v_sum_now = v_sum_after, format('preview keeps the total (%s vs %s)', v_sum_now, v_sum_after);
  assert (select n_now - n_after from dsales.dsales_rfm_config_preview(c2) where segment = 'Warm') = v_exp_team, 'Warm shrinks by exactly the expected customers';
  assert (select n_after - n_now from dsales.dsales_rfm_config_preview(c2) where segment = 'Cold') = v_exp_team, 'Cold grows by exactly the expected customers';
  insert into _p select p.segment, p.n_after from dsales.dsales_rfm_config_preview(c2) p;
  reset role;
  assert (select md5(string_agg(s::text, '|' order by s.key)) from dsales.dsales_rfm_segments s) = v_md5, 'preview writes nothing';
  set local role authenticated;

  -- save: rules used at once, the map equals the preview, a second save moves nobody
  t0 := clock_timestamp();
  res := dsales.dsales_rfm_config_save(c2);
  insert into _r values ('save_ms', round(extract(epoch from clock_timestamp() - t0) * 1000)::text);
  v_moved := (res ->> 'moved')::int;
  assert v_moved = v_exp_all, format('moved must equal the expected %s customers, got %s', v_exp_all, v_moved);
  assert jsonb_array_length(res -> 'config') = 10, 'save returns the whole config';
  assert (select (e ->> 'r_max')::int from jsonb_array_elements(res -> 'config') e where e ->> 'key' = 'Warm') = 45, 'saved Warm r_max';
  assert (select (e ->> 'r_min')::int from jsonb_array_elements(res -> 'config') e where e ->> 'key' = 'Cold') = 46, 'saved Cold r_min';
  select count(*) into v_bad
  from _p full join (select m.segment, m.n from dsales.dsales_rfm_map('team', null) m where m.segment <> '') m on m.segment = _p.segment
  where _p.n_after is distinct from coalesce(m.n, 0);
  assert v_bad = 0, format('after save the team map must equal the preview (%s groups differ)', v_bad);
  res := dsales.dsales_rfm_config_save(c2);
  assert (res ->> 'moved')::int = 0, 'second save moves nobody';
  reset role;
  assert dsales.dsales_rfm(1, 45) = 'Warm' and dsales.dsales_rfm(1, 46) = 'Cold', 'new rules used at once';
  assert (select array_agg(key order by key) from dsales.dsales_rfm_segments where updated_at = now()) = array['Cold', 'Warm'],
         'only changed groups get updated_at';
  assert (select bool_and(updated_by = v_admin) from dsales.dsales_rfm_segments where key in ('Cold', 'Warm')), 'updated_by = the manager';
  select count(*) into v_bad from dsales.dsales_customer_base b where b.rfm is distinct from dsales.dsales_rfm(b.order_count, b.dormant_days);
  assert v_bad = 0, format('rfm column mismatch on %s rows after save', v_bad);
  insert into _r values ('moved', v_moved::text);
  set local role authenticated;

  -- (d) invalid input → invalid_rfm_config (preview and save check the same way)
  cfg := c2;
  v_txt := pg_temp.rfm_try('{}'::jsonb);                                       assert v_txt = 'invalid_rfm_config: not_array', 'not an array: ' || v_txt;
  v_txt := pg_temp.rfm_try(cfg - 9);                                           assert v_txt = 'invalid_rfm_config: keys', '9 groups: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Hot', '{"key": "Warm"}'));     assert v_txt = 'invalid_rfm_config: keys', 'duplicate: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Hot', '{"key": "VIP"}'));      assert v_txt = 'invalid_rfm_config: keys', 'unknown key: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": 0}'));       assert v_txt = 'invalid_rfm_config: range', 'f_min 0: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": null}'));    assert v_txt = 'invalid_rfm_config: range', 'f_min null: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"r_min": -1}'));      assert v_txt = 'invalid_rfm_config: range', 'r_min -1: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Promising', '{"f_max": 1}'));  assert v_txt = 'invalid_rfm_config: range', 'f_max < f_min: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"r_max": 10}'));      assert v_txt = 'invalid_rfm_config: range', 'r_max < r_min: ' || v_txt;
  v_txt := pg_temp.rfm_try(cfg - 9 || '[1]'::jsonb);                           assert v_txt = 'invalid_rfm_config: type', 'element 1: ' || v_txt;
  v_txt := pg_temp.rfm_try(cfg - 9 || '[null]'::jsonb);                        assert v_txt = 'invalid_rfm_config: type', 'element null: ' || v_txt;
  -- "key": null is present (fields ok) but not a string -> type
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"key": null}'));      assert v_txt = 'invalid_rfm_config: type', 'key null: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": 99999999999}')); assert v_txt = 'invalid_rfm_config: type', 'f_min too big: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": "7"}'));     assert v_txt = 'invalid_rfm_config: type', 'f_min "7": ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"no_outreach": "yes"}')); assert v_txt = 'invalid_rfm_config: type', 'no_outreach text: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"tone": {"a": 1}}')); assert v_txt = 'invalid_rfm_config: type', 'tone object: ' || v_txt;
  -- full replace: a group without "tone" is rejected (the element is rebuilt directly, rfm_set would merge)
  v_txt := pg_temp.rfm_try((select jsonb_agg(case when e ->> 'key' = 'Warm' then e - 'tone' else e end order by (e ->> 'sort')::int)
                            from jsonb_array_elements(cfg) e));                  assert v_txt = 'invalid_rfm_config: fields', 'missing tone: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": 1.5}'));     assert v_txt = 'invalid_rfm_config: type', 'f_min 1.5: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"f_min": "x"}'));     assert v_txt = 'invalid_rfm_config: type', 'f_min text: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', '{"template_bebeplay": "not-a-uuid"}')); assert v_txt = 'invalid_rfm_config: type', 'bad uuid: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('tone', repeat('ก', 41))));      assert v_txt = 'invalid_rfm_config: text_length', 'tone 41: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('behavior', repeat('ก', 501)))); assert v_txt = 'invalid_rfm_config: text_length', 'behavior 501: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('action', repeat('ก', 501))));   assert v_txt = 'invalid_rfm_config: text_length', 'action 501: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('template_bebeplay', v_tpl_h))); assert v_txt = 'invalid_rfm_config: template', 'wrong brand: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('template_hosttail', gen_random_uuid()))); assert v_txt = 'invalid_rfm_config: template', 'no such template: ' || v_txt;
  -- accepted: 40 characters of tone, ranges sent for Lost (ignored), both templates of the right brand
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('tone', repeat('ก', 40))));      assert v_txt = 'accepted', 'tone 40: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Lost', '{"f_min": 0, "r_max": -5}'));                    assert v_txt = 'accepted', 'Lost ranges: ' || v_txt;
  v_txt := pg_temp.rfm_try(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('template_bebeplay', v_tpl_b, 'template_hosttail', v_tpl_h))); assert v_txt = 'accepted', 'templates: ' || v_txt;
  v_ok := false;
  begin perform dsales.dsales_rfm_config_save(cfg - 9); exception when others then v_ok := sqlerrm = 'invalid_rfm_config: keys'; end;
  assert v_ok, 'save checks the input too';
  -- anon may call neither
  reset role;
  set local role anon;
  v_ok := false;
  begin perform dsales.dsales_rfm_config_preview(cfg); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'preview: anon -> insufficient_privilege';
  v_ok := false;
  begin perform dsales.dsales_rfm_config_save(cfg); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'save: anon -> insufficient_privilege';
  reset role;
  set local role authenticated;

  -- (e) action context: texts trimmed, templates and no_outreach stored, Lost ranges stay empty
  c3 := pg_temp.rfm_set(pg_temp.rfm_set(cfg, 'Warm', jsonb_build_object('tone', '  ทักเร็ว  ', 'template_bebeplay', v_tpl_b, 'template_hosttail', v_tpl_h)),
                        'Lost', '{"no_outreach": true, "f_min": 3}');
  res := dsales.dsales_rfm_config_save(c3);
  assert (res ->> 'moved')::int = 0, 'action context alone moves nobody';
  cfg := dsales.dsales_rfm_config_get();
  assert (select e ->> 'tone' from jsonb_array_elements(cfg) e where e ->> 'key' = 'Warm') = 'ทักเร็ว', 'tone trimmed';
  assert (select (e ->> 'template_bebeplay')::uuid = v_tpl_b and (e ->> 'template_hosttail')::uuid = v_tpl_h
          from jsonb_array_elements(cfg) e where e ->> 'key' = 'Warm'), 'templates stored';
  assert (select (e ->> 'no_outreach')::boolean and e -> 'f_min' = 'null'::jsonb from jsonb_array_elements(cfg) e where e ->> 'key' = 'Lost'),
         'Lost: no_outreach stored, ranges stay empty';
  reset role;
end $$;
select coalesce(string_agg(k || '=' || v, ', '), '') || ' | OK 33_rfm_config_save' from _r;
rollback;
