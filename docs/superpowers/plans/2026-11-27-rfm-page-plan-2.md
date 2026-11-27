# RFM Page — Plan 2 of 3: the settings page `/rfm/settings`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A manager opens `/rfm/settings`, edits the F/R ranges and the action context (tone, behaviour, recommended campaign, default template per brand, "no batch messages") of the 10 RFM groups, sees how many customers would move before saving, and saves — the whole customer base is regrouped at once.

**Architecture:** Two admin RPCs on top of Plan 1's rules table: `dsales_rfm_config_preview(p_segments)` (no writes: counts per group under the current rules and under the sent rules) and `dsales_rfm_config_save(p_segments)` (validate → write changed rows → `dsales_rfm_apply()` → new config + number of customers moved). Both validate with one internal function `dsales_rfm_config_parse`. The web keeps an editable copy of `state.rfmConfig`, validates it with a pure function that mirrors the SQL checks, and after saving replaces `state.rfmConfig` (new reducer action `setRfmConfig`).

**Tech Stack:** PostgreSQL 17 (Supabase, schema `dsales`), Next.js 15 / React 19, TypeScript strict, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-26-rfm-page-design.md` (sections 4.3 preview/save, 5.1 `/rfm/settings`, 5.4, 5.5 `toThaiError`, 5.6 settings in fixture mode, 7) · mockup https://claude.ai/artifact/8YtHZ539g5h8CCAkJkgAP5 (artboard `Config`)

**Scope of this plan:** spec delivery step 3. **Not in this plan:** enforcing `no_outreach` in `dsales_outreach_preview` / `dsales_enqueue_outreach` and using the group's default template in the send popup (Plan 3). This page stores those two settings; until Plan 3 ships they have no effect, and the page says so.

**Decisions made while planning (not spelled out in the spec):**
- Preview counts the same customers as the `/rfm` map in scope "ทั้งทีม": all brands, without CS/B2B customers, only customers that have a group. So the "ลูกค้าตอนนี้" column equals the team map.
- Sort order, group names and the fallback group (Lost) cannot be changed. Ranges sent for Lost are ignored.
- Save does not wait for the customer-base refresh: if the cron is running it fails at once with `rfm_busy` (the refresh takes ~14 s, longer than the 8 s `statement_timeout` of `authenticated`).
- `dsales_rfm_config_save` returns `{ config, moved }` so the toast can say how many customers changed group.
- The SQL test is `33_rfm_config_save.sql`; Plan 3's no_outreach test becomes `34_rfm_no_outreach.sql` (the spec said 33 — Task 9 updates the spec).

**Task 2 note (2026-11-27):** after the SQL review the committed migration/test got stricter input checks (JSON types, all fields required → `invalid_rfm_config: fields`, trimming of tabs/newlines, explicit parse in preview) and exact Warm→Cold assertions. The committed files are the source of truth; the SQL blocks in Tasks 1–2 below are the first version.

**Read first:** repo `CLAUDE.md` (sections "Supabase", "Migration และ SQL test", "Coding Conventions", "โหมด fixture"). Production database is shared: never touch other schemas, and **ask the user before `apply_migration`, before `git push`, and before merging**.

**Working directory:** `C:\Claude Ai\Directsale\directsales-web-rfm`, branch `feat/rfm-settings` (already created from `origin/main` at 7b4c647, no upstream; `node_modules` is a junction). Commits: English conventional message, blank line, then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Dev server for this worktree: launch config `directsale-rfm-fixtures` (port 3260, fixture mode).

---

## File structure

| File | Responsibility |
|---|---|
| `supabase/tests/33_rfm_config_save.sql` (new) | SQL test of parse / preview / save |
| `supabase/migrations/20261127100000_dsales_rfm_config_save.sql` (new) | the migration |
| `lib/api/types.ts`, `map.ts`, `rpc.ts`, `errors.ts` (modify) | `RfmPreviewRow`, `RfmSaveResult`, `rfmConfigJson`, `previewRfmConfig`, `saveRfmConfig`, two error texts |
| `lib/domain/rfmSettings.ts` (new) | validation, changed groups, preview view, fixture preview, toast text |
| `lib/domain/pool.ts` (modify) | export `daysBetween` |
| `lib/state/reducer.ts` (modify) | action `setRfmConfig` |
| `lib/routes.ts` (modify) | `/rfm/settings` → key `rfm`, title "ตั้งค่า RFM" |
| `components/rfm/useLeaveGuard.ts` (new) | warn before leaving with unsaved changes |
| `components/rfm/RfmSettingsPage.tsx`, `RfmSaveModal.tsx` (new) | the page and its confirm popup |
| `components/rfm/RfmPage.tsx` (modify) | topbar button "ตั้งค่า RFM" (managers) |
| `app/(app)/rfm/settings/page.tsx` (new) | route, managers only |
| `styles/app.css` (modify) | page layout |
| `e2e/rfm-settings.spec.ts` (new), `e2e/mobile-fit.spec.ts` (modify) | e2e |
| `CLAUDE.md`, `docs/DATABASE.md`, spec (modify) | docs |

---

### Task 1: SQL test for preview / save (must fail first)

**Files:**
- Create: `supabase/tests/33_rfm_config_save.sql`

- [ ] **Step 1: Write the test**

```sql
begin;
-- RFM settings (20261127100000): dsales_rfm_config_parse (internal), dsales_rfm_config_preview, dsales_rfm_config_save. Rolled back.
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
  v_sum_now bigint; v_sum_after bigint; v_md5 text; t0 timestamptz; v_moved int; v_txt text;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_sales from auth.users where id not in (select user_id from dsales.dsales_members) limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_sales, 'sales', 'Test Sales', true);
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('bebeplay', 'ทดสอบ RFM', 'สวัสดี {ชื่อ}', v_admin) returning id into v_tpl_b;
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('hosttail', 'ทดสอบ RFM', 'สวัสดี {ชื่อ}', v_admin) returning id into v_tpl_h;
  select md5(string_agg(s::text, '|' order by s.key)) into v_md5 from dsales.dsales_rfm_segments s;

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
  assert (select n_after <= n_now from dsales.dsales_rfm_config_preview(c2) where segment = 'Warm'), 'Warm shrinks';
  assert (select n_after >= n_now from dsales.dsales_rfm_config_preview(c2) where segment = 'Cold'), 'Cold grows';
  insert into _p select p.segment, p.n_after from dsales.dsales_rfm_config_preview(c2) p;
  reset role;
  assert (select md5(string_agg(s::text, '|' order by s.key)) from dsales.dsales_rfm_segments s) = v_md5, 'preview writes nothing';
  set local role authenticated;

  -- save: rules used at once, the map equals the preview, a second save moves nobody
  t0 := clock_timestamp();
  res := dsales.dsales_rfm_config_save(c2);
  insert into _r values ('save_ms', round(extract(epoch from clock_timestamp() - t0) * 1000)::text);
  v_moved := (res ->> 'moved')::int;
  assert v_moved >= 0, format('moved must be a count, got %s', res -> 'moved');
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
```

- [ ] **Step 2: Run it and see it fail**

Run with the Supabase MCP `execute_sql` (`project_id = "nroyacasuchqniaiuirk"`), the whole file as `query`.
Expected: error `function dsales.dsales_rfm_config_preview(jsonb) does not exist` (`dsales_rfm_config_get` already exists from Plan 1).

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/33_rfm_config_save.sql
git commit -m "test(db): RFM settings preview and save" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Migration `dsales_rfm_config_save`

**Files:**
- Create: `supabase/migrations/20261127100000_dsales_rfm_config_save.sql`

- [ ] **Step 1: Write the migration**

```sql
-- dsales: ตั้งค่า RFM จากหน้าเว็บ — ดูผลก่อนบันทึก + บันทึกแล้วคำนวณกลุ่มลูกค้าใหม่ (2026-11-27)
-- spec: docs/superpowers/specs/2026-11-26-rfm-page-design.md ข้อ 4.3 (preview / save), 5.4
-- 1) dsales_rfm_config_parse(p_segments) (ภายใน): ตรวจ + แปลง jsonb (รูปแบบเดียวกับ dsales_rfm_config_get) เป็นแถว
--    ผิด → invalid_rfm_config: not_array | type | keys | range | text_length | template
--    ลำดับ (sort_order), ชื่อกลุ่ม และกลุ่ม fallback (Lost) มาจากตาราง แก้ไม่ได้ · ช่วงที่ส่งมาให้ Lost ไม่ถูกใช้
-- 2) dsales_rfm_config_preview(p_segments) (หัวหน้า, ไม่เขียนข้อมูล): ต่อกลุ่ม n_now (กติกาปัจจุบัน = ค่าในคอลัมน์ rfm) /
--    n_after (กติกาที่ส่งมา) ของลูกค้าทั้งทีมที่มีกลุ่ม ไม่รวม CS-B2B = กลุ่มเดียวกับ dsales_rfm_map('team')
-- 3) dsales_rfm_config_save(p_segments) (หัวหน้า): ตรวจ → ล็อกตัวเดียวกับ refresh ฐานลูกค้า (ไม่รอ: cron กำลังรัน = rfm_busy)
--    → เขียนเฉพาะกลุ่มที่เปลี่ยน (updated_at / updated_by) → dsales_rfm_apply() → { config, moved }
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
  begin
    select count(*), count(distinct j.key), count(*) filter (where s.key is null),
           count(*) filter (where s.key is not null and not s.is_fallback and (
             j.f_min is null or j.f_min < 1 or j.r_min is null or j.r_min < 0
             or (j.f_max is not null and j.f_max < j.f_min) or (j.r_max is not null and j.r_max < j.r_min))),
           count(*) filter (where char_length(btrim(coalesce(j.tone, ''))) > 40
                               or char_length(btrim(coalesce(j.behavior, ''))) > 500
                               or char_length(btrim(coalesce(j.action, ''))) > 500),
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
         btrim(coalesce(j.tone, '')), btrim(coalesce(j.behavior, '')), btrim(coalesce(j.action, '')),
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
  return query
  with r as (select * from dsales.dsales_rfm_config_parse(p_segments)),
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
```

- [ ] **Step 2: Dry run with timing**

One `execute_sql` call: `begin;` + the whole migration file + the test file without its own first `begin;` and last `rollback;` + `rollback;`.
Expected: the last result row ends with `| OK 33_rfm_config_save` and shows `save_ms=…, moved=…`. `save_ms` must be under 4000 (the `authenticated` role has an 8 s `statement_timeout`; Plan 1 measured `dsales_rfm_apply()` on every row at ~2.1 s).
The dry run updates `dsales_rfm_segments` and some `dsales_customer_base` rows inside the transaction and rolls back — tell the user before running it.
If the test fails, fix the migration (not the test) unless the test is wrong about the spec; repeat this step.

Then measure the preview on its own (no writes):

```sql
begin;
<the whole migration file>
do $$
declare v_admin uuid; t0 timestamptz; ms int;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  t0 := clock_timestamp();
  perform * from dsales.dsales_rfm_config_preview(dsales.dsales_rfm_config_get());
  ms := round(extract(epoch from clock_timestamp() - t0) * 1000);
  raise notice 'preview_ms=%', ms;
  reset role;
end $$;
rollback;
```

Expected: `preview_ms` under 2000. If it is slower, replace the correlated `after_key` subquery in `dsales_rfm_config_preview` with a `left join lateral (… limit 1)` on `r` and measure again.

- [ ] **Step 3: Ask the user, then apply**

Ask: "Apply migration `dsales_rfm_config_save` to production? It only adds three functions; no data changes." Only after a yes:
`apply_migration` with `project_id = "nroyacasuchqniaiuirk"`, `name = "dsales_rfm_config_save"`, `query` = the file content.

- [ ] **Step 4: Run the test and the regressions, one file per `execute_sql` call**

`33_rfm_config_save.sql` → last row ends with `OK 33_rfm_config_save`.
Then `32_rfm_config.sql`, `22_rfm_segments.sql`, `31_lead_json_rfm.sql` → each ends with its `OK …` row / no error.
Do **not** run `04`, `04b`, `25`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261127100000_dsales_rfm_config_save.sql
git commit -m "feat(db): RFM settings preview and save RPCs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: API layer — preview and save

**Files:**
- Modify: `lib/api/types.ts` (after `RfmMapRow`), `lib/api/map.ts` (after `mapRfmConfig`), `lib/api/rpc.ts` (after `getRfmMap`), `lib/api/errors.ts` (`ERROR_TEXT`)
- Test: `lib/api/map.test.ts`, `lib/api/rpc.test.ts`, `lib/api/errors.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `lib/api/map.test.ts` (add `rfmConfigJson` to the import from `./map`):

```ts
describe('rfmConfigJson (input of dsales_rfm_config_preview / _save)', () => {
  it('is the inverse of mapRfmConfig', () => {
    const json = rfmConfigJson(DEFAULT_RFM_CONFIG);
    expect(json).toHaveLength(10);
    expect(json[6]).toEqual({
      key: 'Hot', sort: 7, f_min: 1, f_max: 1, r_min: 0, r_max: 30, fallback: false,
      tone: 'ต้อนรับ', behavior: DEFAULT_RFM_CONFIG[6].behavior, action: DEFAULT_RFM_CONFIG[6].action,
      template_bebeplay: null, template_hosttail: null, no_outreach: false,
    });
    expect(mapRfmConfig(json)).toEqual([...DEFAULT_RFM_CONFIG]);
  });
});
```

In `lib/api/rpc.test.ts` add `previewRfmConfig, saveRfmConfig` to the import list and append inside `describe('rpc wrappers', …)` after the RFM test:

```ts
  it('sends the settings to preview and save', async () => {
    const segs = [{ key: 'Hot', sort: 7, f_min: 1, f_max: 1, r_min: 0, r_max: 30, fallback: false, tone: 'ต้อนรับ', behavior: '', action: '',
      template_bebeplay: null, template_hosttail: null, no_outreach: false }];
    rpc.mockResolvedValue({ data: [], error: null });
    await previewRfmConfig(segs);
    expect(rpc).toHaveBeenLastCalledWith('dsales_rfm_config_preview', { p_segments: segs });
    rpc.mockResolvedValue({ data: { config: segs, moved: 3 }, error: null });
    await expect(saveRfmConfig(segs)).resolves.toEqual({ config: segs, moved: 3 });
    expect(rpc).toHaveBeenLastCalledWith('dsales_rfm_config_save', { p_segments: segs });
  });
```

Append to `lib/api/errors.test.ts` (inside its top-level `describe`, or as a new `describe('toThaiError rfm', …)` if the file has several; it already imports `toThaiError`):

```ts
describe('toThaiError: RFM settings', () => {
  it('maps the settings errors', () => {
    expect(toThaiError('invalid_rfm_config: range')).toBe('ตั้งค่า RFM ไม่ถูกต้อง ตรวจช่วง F / R ความยาวข้อความ และ template ของแต่ละกลุ่ม');
    expect(toThaiError('rfm_busy')).toBe('ระบบกำลังอัปเดตฐานลูกค้ารอบเวลา ลองบันทึกใหม่ในอีก 1 นาที');
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run lib/api`
Expected: FAIL — `rfmConfigJson` / `previewRfmConfig` / `saveRfmConfig` are not exported, and the two error texts fall through to the raw message.

- [ ] **Step 3: Implement**

`lib/api/types.ts`, after `RfmMapRow`:

```ts
/** แถวของ dsales_rfm_config_preview: ลูกค้าทั้งทีม (ไม่รวม CS-B2B) ต่อกลุ่ม ตามกติกาปัจจุบัน (n_now) / กติกาที่ส่งไป (n_after) */
export interface RfmPreviewRow { segment: string; n_now: number | string; n_after: number | string }
/** ผลของ dsales_rfm_config_save: config ใหม่ + จำนวนลูกค้าที่ย้ายกลุ่ม */
export interface RfmSaveResult { config: RfmSegJson[]; moved: number }
```

`lib/api/map.ts`, after `mapRfmConfig`:

```ts
/** RfmSeg → รูปแบบเดียวกับ dsales_rfm_config_get (ข้อมูลที่ส่งให้ dsales_rfm_config_preview / _save) */
export function rfmConfigJson(config: ReadonlyArray<RfmSeg>): RfmSegJson[] {
  return config.map((s) => ({
    key: s.key, sort: s.sort, f_min: s.fMin, f_max: s.fMax, r_min: s.rMin, r_max: s.rMax, fallback: s.fallback,
    tone: s.tone, behavior: s.behavior, action: s.action,
    template_bebeplay: s.templateBebeplay, template_hosttail: s.templateHosttail, no_outreach: s.noOutreach,
  }));
}
```

`lib/api/rpc.ts`: add `RfmPreviewRow, RfmSaveResult` to the type import list, then after `getRfmMap`:

```ts
/** หัวหน้า: จำนวนลูกค้าต่อกลุ่ม ตอนนี้ / หลังใช้กติกาที่ส่งไป (ไม่เขียนข้อมูล) */
export const previewRfmConfig = (segments: RfmSegJson[]) => call<RfmPreviewRow[]>('dsales_rfm_config_preview', { p_segments: segments });
/** หัวหน้า: บันทึกกติกา + Action Context แล้วคำนวณกลุ่มของลูกค้าทุกคนใหม่ */
export const saveRfmConfig = (segments: RfmSegJson[]) => call<RfmSaveResult>('dsales_rfm_config_save', { p_segments: segments });
```

`lib/api/errors.ts`, at the end of `ERROR_TEXT` (before `invalid_input`):

```ts
  // ตั้งค่า RFM (20261127100000)
  invalid_rfm_config: 'ตั้งค่า RFM ไม่ถูกต้อง ตรวจช่วง F / R ความยาวข้อความ และ template ของแต่ละกลุ่ม',
  rfm_busy: 'ระบบกำลังอัปเดตฐานลูกค้ารอบเวลา ลองบันทึกใหม่ในอีก 1 นาที',
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/api
git commit -m "feat(web): API wrappers for RFM settings preview and save" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `lib/domain/rfmSettings.ts` — validation, changes, preview

**Files:**
- Create: `lib/domain/rfmSettings.ts`, `lib/domain/rfmSettings.test.ts`
- Modify: `lib/domain/pool.ts:178` (export `daysBetween`)

- [ ] **Step 1: Write the failing test**

`lib/domain/rfmSettings.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { DemoCustomer } from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG, type RfmSeg } from './rfm';
import {
  RFM_TEXT_MAX, RFM_TONE_MAX, demoRfmPoints, parseBound, rfmChangedKeys, rfmConfigErrors, rfmPreviewLocal, rfmPreviewView, rfmSaveText,
} from './rfmSettings';

const cfg = (): RfmSeg[] => DEFAULT_RFM_CONFIG.map((s) => ({ ...s }));
const set = (c: RfmSeg[], key: string, patch: Partial<RfmSeg>): RfmSeg[] => c.map((s) => (s.key === key ? { ...s, ...patch } : s));
const TPL = [{ id: 'tb', brand: 'bebeplay' as const }, { id: 'th', brand: 'hosttail' as const }];

describe('parseBound', () => {
  it('reads a number field: empty = no limit, anything else = Number', () => {
    expect(parseBound('')).toBeNull();
    expect(parseBound('  ')).toBeNull();
    expect(parseBound('45')).toBe(45);
    expect(parseBound(' 7 ')).toBe(7);
    expect(parseBound('1.5')).toBe(1.5);
    expect(Number.isNaN(parseBound('x'))).toBe(true);
  });
});

describe('rfmConfigErrors (same checks as dsales_rfm_config_parse)', () => {
  it('accepts the default rules', () => {
    expect(rfmConfigErrors(cfg(), TPL)).toEqual({});
  });
  it('checks the ranges of every group except the fallback', () => {
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: 0 }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: null }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { fMin: 1.5 }), TPL)).toEqual({ Warm: 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1' });
    expect(rfmConfigErrors(set(cfg(), 'Promising', { fMax: 1 }), TPL)).toEqual({ Promising: 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMin: -1 }), TPL)).toEqual({ Warm: 'R ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 0' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMax: 10 }), TPL)).toEqual({ Warm: 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Warm', { rMax: Number.NaN }), TPL)).toEqual({ Warm: 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่' });
    expect(rfmConfigErrors(set(cfg(), 'Lost', { fMin: 0 }), TPL)).toEqual({});
  });
  it('checks text lengths after trimming', () => {
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX) + '  ' }), TPL)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: 'ก'.repeat(RFM_TONE_MAX + 1) }), TPL)).toEqual({ Hot: 'แนวทางทักยาวเกิน 40 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { behavior: 'ก'.repeat(RFM_TEXT_MAX + 1) }), TPL)).toEqual({ Hot: 'พฤติกรรมลูกค้ายาวเกิน 500 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { action: 'ก'.repeat(RFM_TEXT_MAX + 1) }), TPL)).toEqual({ Hot: 'แคมเปญแนะนำยาวเกิน 500 ตัวอักษร' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { tone: '😀'.repeat(RFM_TONE_MAX) }), TPL)).toEqual({}); // นับ code point เหมือน char_length
  });
  it('checks the template brand when the template list is loaded', () => {
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'tb', templateHosttail: 'th' }), TPL)).toEqual({});
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'th' }), TPL)).toEqual({ Hot: 'template ของ Bebeplay ต้องเป็น template ของแบรนด์ Bebeplay' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateHosttail: 'tb' }), TPL)).toEqual({ Hot: 'template ของ Hosttail ต้องเป็น template ของแบรนด์ Hosttail' });
    expect(rfmConfigErrors(set(cfg(), 'Hot', { templateBebeplay: 'th' }), null)).toEqual({});
  });
});

describe('rfmChangedKeys', () => {
  it('lists the groups whose editable fields differ, in rule order', () => {
    expect(rfmChangedKeys(cfg(), DEFAULT_RFM_CONFIG)).toEqual([]);
    const d = set(set(cfg(), 'Cold', { rMin: 46 }), 'Warm', { rMax: 45, noOutreach: true });
    expect(rfmChangedKeys(d, DEFAULT_RFM_CONFIG)).toEqual(['Warm', 'Cold']);
    expect(rfmChangedKeys(set(cfg(), 'Hot', { tone: 'ต้อนรับ ' }), DEFAULT_RFM_CONFIG)).toEqual(['Hot']);
    expect(rfmChangedKeys(set(cfg(), 'Hot', { fMax: Number.NaN }), DEFAULT_RFM_CONFIG)).toEqual(['Hot']);
  });
});

describe('rfmPreviewView', () => {
  it('orders rows by rule, fills missing groups with 0 and computes the change', () => {
    const v = rfmPreviewView([{ segment: 'Cold', n_now: '476', n_after: 600 }, { segment: 'Warm', n_now: 391, n_after: '267' }], DEFAULT_RFM_CONFIG);
    expect(v.map((r) => r.key)).toEqual(DEFAULT_RFM_CONFIG.map((s) => s.key));
    expect(v.find((r) => r.key === 'Warm')).toEqual({ key: 'Warm', now: 391, after: 267, delta: -124 });
    expect(v.find((r) => r.key === 'Cold')).toEqual({ key: 'Cold', now: 476, after: 600, delta: 124 });
    expect(v.find((r) => r.key === 'Hot')).toEqual({ key: 'Hot', now: 0, after: 0, delta: 0 });
  });
});

describe('fixture preview', () => {
  const c = (id: string, dates: string[]): DemoCustomer => ({ id, name: id, phone: '08' + id, brand: 'bebeplay', purchases: dates.map((date) => ({ date })) } as unknown as DemoCustomer);
  it('turns sample customers into (orders, days) points like demoBase does', () => {
    expect(demoRfmPoints([c('1', ['2026-10-20']), c('2', [])], '2026-11-04')).toEqual([{ orders: 1, days: 15 }, { orders: 0, days: null }]);
  });
  it('counts the points per group under the saved rules and the draft', () => {
    const pts = [{ orders: 1, days: 50 }, { orders: 1, days: 40 }, { orders: 1, days: 70 }, { orders: 0, days: null }];
    const draft = set(set(cfg(), 'Warm', { rMax: 45 }), 'Cold', { rMin: 46 });
    const rows = rfmPreviewLocal(pts, DEFAULT_RFM_CONFIG, draft);
    expect(rows.find((r) => r.segment === 'Warm')).toEqual({ segment: 'Warm', n_now: 2, n_after: 1 });
    expect(rows.find((r) => r.segment === 'Cold')).toEqual({ segment: 'Cold', n_now: 1, n_after: 2 });
    expect(rows.reduce((a, r) => a + Number(r.n_now), 0)).toBe(3);
  });
});

describe('rfmSaveText', () => {
  it('says how many customers changed group', () => {
    expect(rfmSaveText(1234)).toBe('บันทึกตั้งค่า RFM แล้ว · ลูกค้าย้ายกลุ่ม 1,234 ราย');
    expect(rfmSaveText(0)).toBe('บันทึกตั้งค่า RFM แล้ว · ไม่มีลูกค้าย้ายกลุ่ม');
  });
});
```

`DemoCustomer` (`lib/api/types.ts:121`) has more required fields; the test casts because `demoRfmPoints` only reads `purchases[].date` (`purchases[0]` = newest, as `demoBase` in `lib/domain/pool.ts:201` assumes).

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run lib/domain/rfmSettings.test.ts`
Expected: FAIL — cannot find module `./rfmSettings`.

- [ ] **Step 3: Implement**

`lib/domain/pool.ts:178` — export the helper (no other change):

```ts
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from.slice(0, 10) + 'T00:00:00Z')) / 864e5);
```

`lib/domain/rfmSettings.ts`:

```ts
/**
 * หน้าตั้งค่า RFM (/rfm/settings, spec 2026-11-26 ข้อ 5.4) — ฟังก์ชันล้วน
 * กติกาตรวจต้องตรงกับ dsales.dsales_rfm_config_parse (migration 20261127100000)
 */
import type { Brand, DemoCustomer, RfmPreviewRow, Template } from '@/lib/api/types';
import { BRAND } from '@/lib/constants';
import { daysBetween } from './pool';
import { rfmSegment, type RfmSeg } from './rfm';

export const RFM_TONE_MAX = 40;
export const RFM_TEXT_MAX = 500;

/** ช่องตัวเลข: ว่าง = ไม่จำกัด (null) · อื่น ๆ = Number (ทศนิยม/ข้อความ = ไม่ใช่จำนวนเต็ม ให้ rfmConfigErrors จับ) */
export const parseBound = (text: string): number | null => (text.trim() === '' ? null : Number(text.trim()));

const int = (n: number | null): n is number => n !== null && Number.isInteger(n);

/** ความยาวแบบเดียวกับ char_length ของ Postgres หลังตัดช่องว่างหัวท้าย (นับ code point ไม่ใช่ UTF-16) */
export const rfmTextLength = (s: string): number => Array.from(s.trim()).length;

function templateError(id: string | null, brand: Brand, brandOf: ReadonlyMap<string, Brand> | null): string {
  if (!id || !brandOf || brandOf.get(id) === brand) return '';
  return `template ของ ${BRAND[brand]} ต้องเป็น template ของแบรนด์ ${BRAND[brand]}`;
}

function segError(s: RfmSeg, brandOf: ReadonlyMap<string, Brand> | null): string {
  if (!s.fallback) {
    if (!int(s.fMin) || s.fMin < 1) return 'F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1';
    if (s.fMax !== null && (!Number.isInteger(s.fMax) || s.fMax < s.fMin)) return 'F ถึง ต้องว่าง หรือไม่น้อยกว่า F ตั้งแต่';
    if (!int(s.rMin) || s.rMin < 0) return 'R ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 0';
    if (s.rMax !== null && (!Number.isInteger(s.rMax) || s.rMax < s.rMin)) return 'R ถึง ต้องว่าง หรือไม่น้อยกว่า R ตั้งแต่';
  }
  if (rfmTextLength(s.tone) > RFM_TONE_MAX) return `แนวทางทักยาวเกิน ${RFM_TONE_MAX} ตัวอักษร`;
  if (rfmTextLength(s.behavior) > RFM_TEXT_MAX) return `พฤติกรรมลูกค้ายาวเกิน ${RFM_TEXT_MAX} ตัวอักษร`;
  if (rfmTextLength(s.action) > RFM_TEXT_MAX) return `แคมเปญแนะนำยาวเกิน ${RFM_TEXT_MAX} ตัวอักษร`;
  return templateError(s.templateBebeplay, 'bebeplay', brandOf) || templateError(s.templateHosttail, 'hosttail', brandOf);
}

/** ข้อผิดพลาดข้อแรกของแต่ละกลุ่ม (key → ข้อความ) · templates = null (ยังโหลดไม่ได้) = ไม่ตรวจ template */
export function rfmConfigErrors(
  config: ReadonlyArray<RfmSeg>, templates: ReadonlyArray<Pick<Template, 'id' | 'brand'>> | null,
): Record<string, string> {
  const brandOf = templates ? new Map(templates.map((t) => [t.id, t.brand] as const)) : null;
  const out: Record<string, string> = {};
  for (const s of config) {
    const e = segError(s, brandOf);
    if (e) out[s.key] = e;
  }
  return out;
}

const FIELDS = ['fMin', 'fMax', 'rMin', 'rMax', 'tone', 'behavior', 'action', 'templateBebeplay', 'templateHosttail', 'noOutreach'] as const;

/** กลุ่มที่แก้ (ช่องที่แก้ได้ต่างจากที่บันทึกไว้) เรียงตามลำดับกติกาของ draft */
export function rfmChangedKeys(draft: ReadonlyArray<RfmSeg>, saved: ReadonlyArray<RfmSeg>): string[] {
  return draft
    .filter((d) => {
      const s = saved.find((x) => x.key === d.key);
      return !s || FIELDS.some((f) => !Object.is(d[f], s[f]));
    })
    .map((d) => d.key);
}

export interface RfmPreviewLine { key: string; now: number; after: number; delta: number }
/** แถวของ dsales_rfm_config_preview → เรียงตามกติกา กลุ่มที่ไม่มีแถว = 0 */
export function rfmPreviewView(rows: ReadonlyArray<RfmPreviewRow>, config: ReadonlyArray<RfmSeg>): RfmPreviewLine[] {
  return config.map((s) => {
    const r = rows.find((x) => x.segment === s.key);
    const now = Number(r?.n_now ?? 0);
    const after = Number(r?.n_after ?? 0);
    return { key: s.key, now, after, delta: after - now };
  });
}

export interface RfmPoint { orders: number; days: number | null }
/** โหมด fixture: ลูกค้าตัวอย่าง → (จำนวนออเดอร์, วันที่ไม่ได้ซื้อ) แบบเดียวกับ demoBase (purchases[0] = ซื้อล่าสุด) */
export function demoRfmPoints(customers: ReadonlyArray<DemoCustomer>, today: string): RfmPoint[] {
  return customers.map((c) => {
    const last = c.purchases[0]?.date ?? null;
    return { orders: c.purchases.length, days: last ? daysBetween(last, today) : null };
  });
}

/** โหมด fixture: นับต่อกลุ่มตามกติกาที่บันทึก (n_now) / draft (n_after) — ลูกค้าที่ไม่มีกลุ่มไม่นับ เหมือน server */
export function rfmPreviewLocal(points: ReadonlyArray<RfmPoint>, saved: ReadonlyArray<RfmSeg>, draft: ReadonlyArray<RfmSeg>): RfmPreviewRow[] {
  const count = (config: ReadonlyArray<RfmSeg>) => {
    const out: Record<string, number> = {};
    for (const p of points) {
      const k = rfmSegment(p.orders, p.days, config);
      if (k) out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  };
  const now = count(saved);
  const after = count(draft);
  return saved.map((s) => ({ segment: s.key, n_now: now[s.key] ?? 0, n_after: after[s.key] ?? 0 }));
}

export const rfmSaveText = (moved: number): string =>
  moved > 0 ? `บันทึกตั้งค่า RFM แล้ว · ลูกค้าย้ายกลุ่ม ${moved.toLocaleString('th-TH')} ราย` : 'บันทึกตั้งค่า RFM แล้ว · ไม่มีลูกค้าย้ายกลุ่ม';
```

`BRAND` in `lib/constants.ts` maps `bebeplay` → `Bebeplay`, `hosttail` → `Hosttail`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run lib/domain`
Expected: PASS (including the existing `pool.test.ts`).

- [ ] **Step 5: Commit**

```bash
git add lib/domain/rfmSettings.ts lib/domain/rfmSettings.test.ts lib/domain/pool.ts
git commit -m "feat(web): RFM settings validation, change list and preview helpers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: State and route

**Files:**
- Modify: `lib/state/reducer.ts`, `lib/state/reducer.test.ts`, `lib/routes.ts`, `lib/routes.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `lib/state/reducer.test.ts` inside `describe('reducer', …)`:

```ts
  it('setRfmConfig replaces the RFM rules (after saving the settings)', () => {
    const next = DEFAULT_RFM_CONFIG.map((s) => (s.key === 'Warm' ? { ...s, rMax: 45 } : s));
    const s = reducer(ready, { type: 'setRfmConfig', config: next });
    expect(s.rfmConfig.find((x) => x.key === 'Warm')?.rMax).toBe(45);
    expect(reducer({ ...ready, phase: 'expired' }, { type: 'setRfmConfig', config: next }).rfmConfig).toEqual(ready.rfmConfig);
  });
```

In `lib/routes.test.ts`, add to the first test:

```ts
    expect(routeKey('/rfm/settings')).toBe('rfm');
```

and to the second test:

```ts
    expect(routeMeta('/rfm/settings/', [])).toEqual({ key: 'rfm', title: 'ตั้งค่า RFM', sub: 'เกณฑ์และแนวทางของแต่ละกลุ่ม' });
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run lib/state/reducer.test.ts lib/routes.test.ts`
Expected: FAIL — `rfmConfig` is unchanged after `setRfmConfig`, and `/rfm/settings` maps to `leads`.

- [ ] **Step 3: Implement**

`lib/state/reducer.ts`:
- in `Action` add, after `invalidatePool`:

```ts
  /** หลังบันทึกหน้าตั้งค่า RFM: กติกา + Action Context ชุดใหม่ */
  | { type: 'setRfmConfig'; config: RfmSeg[] }
```

- add `'setRfmConfig'` to `DATA_ACTIONS`;
- in `reducer`, before `case 'setBrand':`:

```ts
    case 'setRfmConfig':
      return { ...state, rfmConfig: action.config };
```

`lib/routes.ts`:

```ts
const PATH_KEYS: Record<string, RouteKey> = {
  '/leads': 'leads', '/mine': 'mine', '/pool': 'pool', '/rfm': 'rfm', '/rfm/settings': 'rfm', '/outreach': 'outreach', '/campaigns/bebeplay': 'campaign-bebeplay',
  '/campaigns/hosttail': 'campaign-hosttail', '/dashboard': 'dashboard', '/setup': 'setup',
};

/** หน้าย่อยที่ใช้เมนูเดียวกับหน้าหลัก (key เดียวกัน) แต่มีหัวข้อของตัวเอง */
const SUB_TITLES: Record<string, [string, string]> = {
  '/rfm/settings': ['ตั้งค่า RFM', 'เกณฑ์และแนวทางของแต่ละกลุ่ม'],
};

const normPath = (pathname: string | null): string => (pathname || '/').replace(/\/+$/, '');

export function routeKey(pathname: string | null): RouteKey {
  return PATH_KEYS[normPath(pathname)] ?? 'leads';
}
```

and at the start of `routeMeta`, after `const key = routeKey(pathname);`:

```ts
  const sub = SUB_TITLES[normPath(pathname)];
  if (sub) return { key, title: sub[0], sub: sub[1] };
```

- [ ] **Step 4: Run the tests and the type check**

Run: `npx vitest run lib/state lib/routes.test.ts` then `npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add lib/state/reducer.ts lib/state/reducer.test.ts lib/routes.ts lib/routes.test.ts
git commit -m "feat(web): setRfmConfig action and the /rfm/settings route title" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Leave guard

**Files:**
- Create: `components/rfm/useLeaveGuard.ts`

No unit test (DOM listeners only); the e2e in Task 8 covers it.

- [ ] **Step 1: Implement**

```ts
'use client';

import { useEffect } from 'react';

export const LEAVE_TEXT = 'ยังไม่ได้บันทึกตั้งค่า RFM ออกจากหน้านี้เลยไหม?';

/**
 * มีการแก้ที่ยังไม่บันทึก → เตือนก่อนปิดแท็บ/โหลดหน้าใหม่ (beforeunload) และก่อนกดลิงก์ในแอป (เมนูซ้าย, ปุ่มกลับ)
 * ลิงก์ของ next/link ทำงานใน listener ของ React ที่ root — listener แบบ capture บน document ทำงานก่อน จึงหยุดได้
 * ไม่ครอบปุ่ม back ของเบราว์เซอร์ (App Router ไม่มีทางกันการเปลี่ยนหน้าแบบนั้น)
 */
export function useLeaveGuard(dirty: boolean, text: string = LEAVE_TEXT): void {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const href = a?.getAttribute('href') ?? '';
      if (!a || href.startsWith('#') || a.getAttribute('target') === '_blank') return;
      if (!window.confirm(text)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, text]);
}
```

- [ ] **Step 2: Type check and commit**

Run: `npm run typecheck` → no errors.

```bash
git add components/rfm/useLeaveGuard.ts
git commit -m "feat(web): warn before leaving the RFM settings with unsaved changes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The settings page

**Files:**
- Create: `components/rfm/RfmSettingsPage.tsx`, `components/rfm/RfmSaveModal.tsx`, `app/(app)/rfm/settings/page.tsx`
- Modify: `components/rfm/RfmPage.tsx` (topbar button), `styles/app.css` (after the `.rfm-*` block, before `@media (max-width: 900px)`)

Layout (artboard `Config`): rules table (full width) → two cards side by side on desktop, stacked on mobile: guidance form of the selected group, preview → sticky save bar.

- [ ] **Step 1: Confirm popup**

`components/rfm/RfmSaveModal.tsx`:

```tsx
'use client';

import { CloseButton } from '@/components/ui/CloseButton';
import { mapRfmConfig, rfmConfigJson } from '@/lib/api/map';
import { saveRfmConfig } from '@/lib/api/rpc';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import type { RfmSeg } from '@/lib/domain/rfm';
import { rfmSaveText } from '@/lib/domain/rfmSettings';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';

/** ยืนยันบันทึกตั้งค่า RFM → dsales_rfm_config_save → state.rfmConfig ใหม่ + ถังลูกค้า/แผนที่โหลดใหม่ */
export function RfmSaveModal({ draft, changed, moving }: { draft: RfmSeg[]; changed: string[]; moving: number | null }) {
  const { live } = useAppState();
  const { closeModal, toast, toastError, dispatch, once } = useActions();
  const seq = useModalSeq();

  function onConfirm() {
    if (!live) {
      closeModal(seq);
      toast(FIXTURE_NO_WRITE);
      return;
    }
    // once = กันกดซ้ำ (กดซ้อนระหว่างบันทึกไม่ทำอะไร)
    void once('rfm-save', async () => {
      try {
        const res = await saveRfmConfig(rfmConfigJson(draft));
        dispatch({ type: 'setRfmConfig', config: mapRfmConfig(res.config) });
        dispatch({ type: 'invalidatePool' });
        closeModal(seq);
        toast(rfmSaveText(Number(res.moved) || 0));
      } catch (e) {
        toastError(e);
      }
    });
  }

  return (
    <>
      <div className="modal-h"><h3>บันทึกตั้งค่า RFM?</h3><CloseButton /></div>
      <div className="modal-b">
        <p style={{ margin: 0 }}>แก้ {changed.length} กลุ่ม: <b>{changed.join(', ')}</b></p>
        {moving !== null ? <p style={{ margin: '8px 0 0' }}>ลูกค้าจะย้ายกลุ่มประมาณ <b className="num">{moving.toLocaleString('th-TH')}</b> ราย</p> : null}
        <p className="help" style={{ marginTop: 10 }}>
          ระบบจะคำนวณกลุ่มของลูกค้าทุกคนใหม่ทันที (ไม่กี่วินาที) ตัวเลขในหน้ากลุ่ม RFM ลูกค้าของฉัน ถังกลาง และ Direct Sale จะเปลี่ยนตาม
        </p>
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ยกเลิก</button>
        <button className="btn primary" id="rfm-save-ok" onClick={onConfirm}>ยืนยันบันทึก</button>
      </div>
    </>
  );
}
```

- [ ] **Step 2: The page component**

`components/rfm/RfmSettingsPage.tsx`:

```tsx
'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { TopbarActions } from '@/components/shell/TopbarActions';
import { rfmConfigJson } from '@/lib/api/map';
import { getTemplates, previewRfmConfig } from '@/lib/api/rpc';
import type { RfmPreviewRow, Template } from '@/lib/api/types';
import { rfmRuleText, rfmSlug, type RfmSeg } from '@/lib/domain/rfm';
import { rfmGrid } from '@/lib/domain/rfmGrid';
import {
  RFM_TEXT_MAX, RFM_TONE_MAX, demoRfmPoints, parseBound, rfmChangedKeys, rfmConfigErrors, rfmPreviewLocal, rfmPreviewView, rfmTextLength,
} from '@/lib/domain/rfmSettings';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { RfmMap } from './RfmMap';
import { RfmSaveModal } from './RfmSaveModal';
import { useLeaveGuard } from './useLeaveGuard';

type Bound = 'fMin' | 'fMax' | 'rMin' | 'rMax';
const BOUNDS: ReadonlyArray<[Bound, string]> = [['fMin', 'F ตั้งแต่'], ['fMax', 'F ถึง'], ['rMin', 'R ตั้งแต่'], ['rMax', 'R ถึง']];
const num = (n: number): string => n.toLocaleString('th-TH');
const boundText = (n: number | null): string => (n === null || Number.isNaN(n) ? '' : String(n));

/**
 * หน้าตั้งค่า RFM (หัวหน้า, spec 2026-11-26 ข้อ 5.4): แก้ช่วง F/R + Action Context ของ 10 กลุ่ม → ดูผลก่อนบันทึก → บันทึกและคำนวณใหม่
 * ลำดับกติกาและกลุ่ม Lost (รับที่เหลือ) แก้ไม่ได้ · โหมด fixture: แก้/ดูผลในหน่วยความจำ บันทึก = toast
 */
export function RfmSettingsPage() {
  const { live, rfmConfig, customers, today, outreachDemo } = useAppState();
  const { openModal, toastError, once } = useActions();
  const [draft, setDraft] = useState<RfmSeg[]>(() => rfmConfig.map((s) => ({ ...s })));
  const [sel, setSel] = useState<string>(rfmConfig[0]?.key ?? '');
  const [templates, setTemplates] = useState<Template[] | null>(live ? null : (outreachDemo?.templates ?? []));
  const [nowRows, setNowRows] = useState<RfmPreviewRow[] | null>(null);
  const [preview, setPreview] = useState<{ rows: RfmPreviewRow[]; forDraft: string } | null>(null);

  // บันทึกแล้ว (state.rfmConfig เปลี่ยน) = เริ่มจากค่าใหม่ ล้างผลก่อนบันทึก และนับ "ลูกค้าตอนนี้" ใหม่
  useEffect(() => {
    setDraft(rfmConfig.map((s) => ({ ...s })));
    setPreview(null);
    setNowRows(null);
  }, [rfmConfig]);

  const points = useMemo(() => (live ? [] : demoRfmPoints(customers, today)), [live, customers, today]);

  useEffect(() => {
    if (nowRows) return;
    if (!live) {
      setNowRows(rfmPreviewLocal(points, rfmConfig, rfmConfig));
      return;
    }
    let alive = true;
    previewRfmConfig(rfmConfigJson(rfmConfig)).then((rows) => alive && setNowRows(rows || []), (e: unknown) => alive && toastError(e));
    return () => {
      alive = false;
    };
  }, [live, nowRows, points, rfmConfig, toastError]);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getTemplates(null).then((t) => alive && setTemplates(t || []), (e: unknown) => alive && toastError(e));
    return () => {
      alive = false;
    };
  }, [live, toastError]);

  const errors = useMemo(() => rfmConfigErrors(draft, templates), [draft, templates]);
  const hasErr = Object.keys(errors).length > 0;
  const changed = useMemo(() => rfmChangedKeys(draft, rfmConfig), [draft, rfmConfig]);
  const dirty = changed.length > 0;
  useLeaveGuard(dirty);

  const draftKey = JSON.stringify(draft);
  const view = preview ? rfmPreviewView(preview.rows, draft) : null;
  const stale = !!preview && preview.forDraft !== draftKey;
  const moving = view && !stale ? view.reduce((a, r) => a + Math.max(r.delta, 0), 0) : null;
  const nowCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of nowRows ?? []) m[r.segment] = Number(r.n_now);
    return m;
  }, [nowRows]);
  const grid = useMemo(() => (hasErr ? null : rfmGrid(draft)), [draft, hasErr]);
  const afterCount = useMemo(() => (view ? Object.fromEntries(view.map((r) => [r.key, r.after])) : null), [view]);
  const cur = draft.find((s) => s.key === sel) ?? null;

  const patch = (key: string, p: Partial<RfmSeg>) => setDraft((d) => d.map((s) => (s.key === key ? { ...s, ...p } : s)));
  const patchBound = (key: string, b: Bound, v: number | null) => {
    const p: Partial<RfmSeg> = {};
    p[b] = v;
    patch(key, p);
  };
  const pick = (key: string) => {
    setSel(key);
    document.getElementById('rfm-guide')?.scrollIntoView({ block: 'nearest' });
  };

  function onPreview() {
    if (hasErr) return;
    if (!live) {
      setPreview({ rows: rfmPreviewLocal(points, rfmConfig, draft), forDraft: draftKey });
      return;
    }
    void once('rfm-preview', async () => {
      try {
        const rows = await previewRfmConfig(rfmConfigJson(draft));
        setPreview({ rows: rows || [], forDraft: draftKey });
      } catch (e) {
        toastError(e);
      }
    });
  }

  const tplOptions = (brand: 'bebeplay' | 'hosttail', value: string | null) =>
    (templates ?? []).filter((t) => t.brand === brand && (t.active || t.id === value));

  return (
    <>
      <TopbarActions>
        <Link className="btn" href="/rfm" id="rfm-back"><span className="lbl-long">← กลับหน้ากลุ่ม RFM</span><span className="lbl-short">← กลับ</span></Link>
      </TopbarActions>

      <section className="card rfm-card" id="rfm-rules">
        <div className="rfm-head">
          <h2>เกณฑ์ของแต่ละกลุ่ม</h2>
          <span className="sub">เช็กจากบนลงล่าง ข้อแรกที่ตรง = กลุ่มนั้น · ช่อง &quot;ถึง&quot; ว่าง = ไม่จำกัด · F = จำนวนครั้งที่ซื้อ · R = วันนับจากซื้อล่าสุด</span>
        </div>
        <div className="table-wrap">
          <table className="rfm-rules">
            <thead>
              <tr>
                <th>ลำดับ</th><th>กลุ่ม</th>
                {BOUNDS.map(([, label]) => <th key={label}>{label}</th>)}
                <th className="num">ลูกค้าตอนนี้</th><th />
              </tr>
            </thead>
            <tbody>
              {draft.map((s) => (
                <RuleRow
                  key={s.key} s={s} on={s.key === sel} err={errors[s.key] ?? ''} now={nowRows ? (nowCount[s.key] ?? 0) : null}
                  changed={changed.includes(s.key)} onBound={(b, v) => patchBound(s.key, b, v)} onPick={() => pick(s.key)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="rfm-settings-grid">
        {cur ? (
          <section className="card rfm-card" id="rfm-guide" data-seg={cur.key}>
            <div className="rfm-title">
              <h2><span className={`rfm-dot rfm-seg-${rfmSlug(cur.key)}`} aria-hidden="true" />แนวทางของกลุ่ม {cur.key}</h2>
            </div>
            <div className="sub">{hasErr && errors[cur.key] ? errors[cur.key] : rfmRuleText(cur)}</div>
            <div className="field">
              <label htmlFor="rfm-tone">แนวทางทัก (สั้น ๆ)</label>
              <input className="input" id="rfm-tone" value={cur.tone} onChange={(e) => patch(cur.key, { tone: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.tone)}/{RFM_TONE_MAX}</span>
            </div>
            <div className="field">
              <label htmlFor="rfm-behavior">พฤติกรรมลูกค้า</label>
              <textarea className="textarea" id="rfm-behavior" value={cur.behavior} onChange={(e) => patch(cur.key, { behavior: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.behavior)}/{RFM_TEXT_MAX}</span>
            </div>
            <div className="field">
              <label htmlFor="rfm-action-text">แคมเปญแนะนำ</label>
              <textarea className="textarea" id="rfm-action-text" value={cur.action} onChange={(e) => patch(cur.key, { action: e.target.value })} />
              <span className="help num">{rfmTextLength(cur.action)}/{RFM_TEXT_MAX}</span>
            </div>
            <div className="rfm-tpl-row">
              {(['bebeplay', 'hosttail'] as const).map((brand) => {
                const value = brand === 'bebeplay' ? cur.templateBebeplay : cur.templateHosttail;
                const setTpl = (id: string | null) => patch(cur.key, brand === 'bebeplay' ? { templateBebeplay: id } : { templateHosttail: id });
                return (
                  <div className="field" key={brand}>
                    <label htmlFor={`rfm-tpl-${brand}`}>template เริ่มต้น {brand === 'bebeplay' ? 'Bebeplay' : 'Hosttail'}</label>
                    <select className="select" id={`rfm-tpl-${brand}`} value={value ?? ''} disabled={!templates}
                      onChange={(e) => setTpl(e.target.value || null)}>
                      <option value="">ไม่กำหนด</option>
                      {tplOptions(brand, value).map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? '' : ' (ปิดใช้งาน)'}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
            <label className="switch">
              <input type="checkbox" id="rfm-no-outreach" checked={cur.noOutreach} onChange={(e) => patch(cur.key, { noOutreach: e.target.checked })} />
              <span></span>ไม่ส่งข้อความเป็นชุดให้กลุ่มนี้
            </label>
            <p className="help">template เริ่มต้นและ &quot;ไม่ส่งข้อความเป็นชุด&quot; ยังไม่มีผลกับหน้าส่งข้อความ — จะใช้งานได้ในการอัปเดตถัดไป</p>
          </section>
        ) : null}

        <section className="card rfm-card" id="rfm-preview" aria-live="polite">
          <div className="rfm-head">
            <h2>ผลก่อนบันทึก</h2>
            <span className="sub">ลูกค้าทั้งทีม ทุกแบรนด์ ที่มีกลุ่ม</span>
          </div>
          {!view ? (
            <div className="sub">แก้เกณฑ์แล้วกด &quot;ดูผลก่อนบันทึก&quot; เพื่อดูว่าลูกค้าแต่ละกลุ่มจะเปลี่ยนเท่าไร</div>
          ) : (
            <>
              {stale ? <div className="rfm-warn" id="rfm-preview-stale">เกณฑ์เปลี่ยนหลังดูผล กด &quot;ดูผลก่อนบันทึก&quot; อีกครั้ง</div> : null}
              <div className="table-wrap">
                <table className="rfm-preview-table">
                  <thead><tr><th>กลุ่ม</th><th className="num">ตอนนี้</th><th className="num">หลังแก้</th><th className="num">เปลี่ยน</th></tr></thead>
                  <tbody>
                    {view.map((r) => (
                      <tr key={r.key} data-seg={r.key} className={r.delta ? 'changed' : ''}>
                        <td><span className={`rfm-dot rfm-seg-${rfmSlug(r.key)}`} aria-hidden="true" />{r.key}</td>
                        <td className="num">{num(r.now)}</td>
                        <td className="num">{num(r.after)}</td>
                        <td className={`num rfm-delta${r.delta > 0 ? ' up' : r.delta < 0 ? ' down' : ''}`}>{r.delta > 0 ? '+' : ''}{num(r.delta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {grid ? (
            <>
              <div className="sub">แผนที่ตามเกณฑ์ที่แก้ (แตะกลุ่มเพื่อแก้แนวทาง)</div>
              <RfmMap grid={grid} counts={afterCount} selected={sel} onSelect={pick} />
            </>
          ) : null}
        </section>
      </div>

      <div className="rfm-save-bar">
        <span className="sub" id="rfm-dirty">{dirty ? `แก้แล้ว ${changed.length} กลุ่ม ยังไม่บันทึก` : 'ยังไม่มีการแก้'}</span>
        <button className="btn" id="rfm-reset" disabled={!dirty} onClick={() => { setDraft(rfmConfig.map((s) => ({ ...s }))); setPreview(null); }}>
          ยกเลิกการแก้
        </button>
        <button className="btn" id="rfm-preview-btn" disabled={hasErr} onClick={onPreview}>ดูผลก่อนบันทึก</button>
        <button
          className="btn primary" id="rfm-save" disabled={!dirty || hasErr}
          onClick={() => openModal(<RfmSaveModal draft={draft} changed={changed} moving={moving} />, 'sm')}
        >
          <span className="lbl-long">บันทึกและคำนวณใหม่</span><span className="lbl-short">บันทึก</span>
        </button>
      </div>
    </>
  );
}

function RuleRow({ s, on, err, now, changed, onBound, onPick }: {
  s: RfmSeg; on: boolean; err: string; now: number | null; changed: boolean; onBound: (b: Bound, v: number | null) => void; onPick: () => void;
}) {
  return (
    <>
      <tr data-seg={s.key} className={`${on ? 'on' : ''}${changed ? ' changed' : ''}`}>
        <td className="num">{s.sort}</td>
        <td><span className={`rfm-dot rfm-seg-${rfmSlug(s.key)}`} aria-hidden="true" />{s.key}</td>
        {s.fallback ? (
          <td colSpan={4} className="sub">ลูกค้าที่เหลือทั้งหมด</td>
        ) : (
          BOUNDS.map(([b, label]) => (
            <td key={b}>
              <input
                className="input" type="number" inputMode="numeric" min={b === 'fMin' ? 1 : 0} step={1} data-k={b}
                aria-label={`${s.key} ${label}`} aria-invalid={!!err} placeholder={b === 'fMax' || b === 'rMax' ? 'ไม่จำกัด' : ''}
                value={boundText(s[b])} onChange={(e) => onBound(b, parseBound(e.target.value))}
              />
            </td>
          ))
        )}
        <td className="num">{now === null ? '…' : num(now)}</td>
        <td><button type="button" className="btn sm" data-guide aria-pressed={on} onClick={onPick}>แนวทาง</button></td>
      </tr>
      {err ? <tr className="rfm-err-row"><td colSpan={8} className="rfm-err" data-err={s.key}>{s.key}: {err}</td></tr> : null}
    </>
  );
}
```

Notes for the implementer:
- `boundText(NaN)` is `''`: when the field holds an invalid number the browser keeps showing what was typed (`type="number"` reports `''` for unparsable text), and `rfmConfigErrors` already flags it.
- Check `BRAND` / `Brand` imports are unused here (they are not needed); `npm run lint` must pass.
- `rfmGrid` is only called when there are no errors (it assumes valid ranges).
- `RfmMap` renders `id="rfm-map"`; only one map is on this page, so the id stays unique.

- [ ] **Step 3: Route (managers only)**

`app/(app)/rfm/settings/page.tsx`:

```tsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RfmSettingsPage } from '@/components/rfm/RfmSettingsPage';
import { useApp } from '@/lib/state/AppProvider';

export default function Page() {
  const { state } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!state.isAdmin) router.replace('/rfm'); // ตั้งค่า RFM เฉพาะหัวหน้า (spec ข้อ 5.1)
  }, [state.isAdmin, router]);
  if (!state.isAdmin) return null;
  return <RfmSettingsPage />;
}
```

- [ ] **Step 4: Topbar button on `/rfm`**

In `components/rfm/RfmPage.tsx`:
- add imports `import Link from 'next/link';` and `import { TopbarActions } from '@/components/shell/TopbarActions';`
- as the first child of the returned fragment:

```tsx
      {isAdmin ? (
        <TopbarActions>
          <Link className="btn" href="/rfm/settings" id="rfm-settings-link">ตั้งค่า RFM</Link>
        </TopbarActions>
      ) : null}
```

- [ ] **Step 5: CSS**

In `styles/app.css`, after the last `.rfm-*` rule and before `@media (max-width: 900px)`:

```css
/* ตั้งค่า RFM (/rfm/settings) */
.rfm-rules th, .rfm-rules td { white-space: nowrap; }
.rfm-rules .input { width: 88px; min-height: 34px; padding: 4px 8px; }
.rfm-rules tr.on > td { background: var(--accent-soft); }
.rfm-rules tr.changed > td:nth-child(2) { font-weight: 600; }
.rfm-rules .input[aria-invalid="true"] { border-color: var(--bad); }
.rfm-err { color: var(--bad); font-size: 13px; padding-top: 0; }
.rfm-settings-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; margin-top: 16px; align-items: start; }
.rfm-tpl-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.rfm-preview-table tr.changed > td { font-weight: 600; }
.rfm-delta.up { color: var(--ok); }
.rfm-delta.down { color: var(--bad); }
.rfm-save-bar {
  position: sticky; bottom: 0; z-index: 2; margin-top: 16px; padding: 12px 16px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  justify-content: flex-end; background: var(--surface); border-top: 1px solid var(--border); box-shadow: var(--shadow-sm);
}
.rfm-save-bar .sub { margin-right: auto; }
```

Inside the existing `@media (max-width: 900px)` block add:

```css
  .rfm-settings-grid, .rfm-tpl-row { grid-template-columns: 1fr; }
```

Inside the existing `@media (max-width: 760px)` block add (the generic rule at the top of that block already gives `.input` / `.btn` `min-height: var(--tap)` and 16px text):

```css
  .rfm-rules .input { width: 72px; min-height: var(--tap); }
  .rfm-save-bar { padding: 10px 12px; }
  .rfm-save-bar .sub { flex-basis: 100%; }
```

Check that `--ok`, `--bad`, `--surface`, `--accent-soft`, `--shadow-sm` exist in `styles/tokens.css` with dark values (they do as of 7b4c647); do not add new colours.

- [ ] **Step 6: Check it by hand in fixture mode**

Start the preview server `directsale-rfm-fixtures` (port 3260) and open `/rfm/settings`:
- title "ตั้งค่า RFM", 10 rows, Lost row shows "ลูกค้าที่เหลือทั้งหมด", "ลูกค้าตอนนี้" filled;
- set Warm "R ถึง" to 45 and Cold "R ตั้งแต่" to 46 → "แก้แล้ว 2 กลุ่ม ยังไม่บันทึก"; "ดูผลก่อนบันทึก" shows the table with Warm/Cold changed and the map;
- set Warm "F ตั้งแต่" to 0 → red error row, preview and save disabled;
- "บันทึกและคำนวณใหม่" → popup → "ยืนยันบันทึก" → toast "โหมด fixture: ไม่ได้บันทึกลง Supabase";
- with unsaved changes click any menu item → confirm dialog; dismiss = stay;
- at 390 px: no sideways scroll of the page, cards stacked, save bar at the bottom.
Check the console for errors (`read_console_messages`).

- [ ] **Step 7: Type check, lint, unit tests, commit**

Run: `npm run typecheck && npm run lint && npm test` → all pass.

```bash
git add components/rfm app/\(app\)/rfm/settings styles/app.css
git commit -m "feat(web): RFM settings page with preview and save" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: e2e

**Files:**
- Create: `e2e/rfm-settings.spec.ts`
- Modify: `e2e/mobile-fit.spec.ts:7`

- [ ] **Step 1: Write the e2e test**

`e2e/rfm-settings.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { pinAllBrands } from './brand-pin';

// /rfm/settings (โหมด fixture: Dev MPD หัวหน้า) — แก้เกณฑ์ → ดูผล → บันทึก (fixture = toast) · เตือนก่อนออกเมื่อยังไม่บันทึก
const APP = 'http://127.0.0.1:3100';

test.beforeEach(async ({ page }) => {
  await pinAllBrands(page);
});

for (const size of [{ tag: 'desktop', width: 1440, height: 900 }, { tag: 'mobile', width: 390, height: 844 }]) {
  test(`rfm settings: edit, preview, save (${size.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`${APP}/rfm`);
    await expect(page.locator('#page-title')).toHaveText('กลุ่มลูกค้า RFM', { timeout: 60_000 });
    await page.locator('#rfm-settings-link').click();
    await expect(page).toHaveURL(/\/rfm\/settings$/);
    await expect(page.locator('#page-title')).toHaveText('ตั้งค่า RFM');

    const rows = page.locator('#rfm-rules tbody tr[data-seg]');
    await expect(rows).toHaveCount(10);
    await expect(rows.last()).toContainText('ลูกค้าที่เหลือทั้งหมด');
    await expect(page.locator('#rfm-dirty')).toHaveText('ยังไม่มีการแก้');
    await expect(page.locator('#rfm-save')).toBeDisabled();

    // Warm 31–45, Cold 46–90
    const box = (label: string) => page.getByLabel(label, { exact: true });
    await box('Warm R ถึง').fill('45');
    await box('Cold R ตั้งแต่').fill('46');
    await expect(page.locator('#rfm-dirty')).toHaveText('แก้แล้ว 2 กลุ่ม ยังไม่บันทึก');
    await page.locator('#rfm-preview-btn').click();
    await expect(page.locator('#rfm-preview tbody tr')).toHaveCount(10);
    const total = async (col: number) =>
      (await page.locator(`#rfm-preview tbody td:nth-child(${col})`).allInnerTexts()).reduce((a, t) => a + Number(t.replace(/,/g, '')), 0);
    expect(await total(2)).toBe(await total(3)); // ย้ายกลุ่ม ไม่หาย
    await expect(page.locator('#rfm-preview #rfm-map')).toBeVisible();

    // ค่าผิด → แถว error, ปุ่มดูผล/บันทึกปิด · แก้กลับ → เปิด
    await box('Warm F ตั้งแต่').fill('0');
    await expect(page.locator('[data-err="Warm"]')).toHaveText('Warm: F ตั้งแต่ ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    await expect(page.locator('#rfm-save')).toBeDisabled();
    await expect(page.locator('#rfm-preview-btn')).toBeDisabled();
    await box('Warm F ตั้งแต่').fill('1');
    await expect(page.locator('[data-err="Warm"]')).toHaveCount(0);
    await expect(page.locator('#rfm-preview-stale')).toHaveCount(0); // กลับเป็นค่าเดียวกับตอนดูผล

    // แนวทางของกลุ่ม · แก้หลังดูผล = ผลเก่า
    await page.locator('#rfm-rules tr[data-seg="Lost"] [data-guide]').click();
    await expect(page.locator('#rfm-guide')).toHaveAttribute('data-seg', 'Lost');
    await page.locator('#rfm-no-outreach').check({ force: true });
    await expect(page.locator('#rfm-dirty')).toHaveText('แก้แล้ว 3 กลุ่ม ยังไม่บันทึก');
    await expect(page.locator('#rfm-preview-stale')).toBeVisible();

    // บันทึก (fixture = toast เท่านั้น)
    await page.locator('#rfm-save').click();
    await expect(page.locator('.modal')).toContainText('แก้ 3 กลุ่ม: Warm, Cold, Lost');
    await page.locator('#rfm-save-ok').click();
    await expect(page.locator('#toast')).toHaveText('โหมด fixture: ไม่ได้บันทึกลง Supabase');

    // ยังไม่บันทึกแล้วกดเมนู = ถามก่อน · ไม่ยืนยัน = อยู่หน้าเดิม
    page.once('dialog', (d) => void d.dismiss());
    await page.locator('#rfm-back').click();
    await expect(page).toHaveURL(/\/rfm\/settings$/);
    // ยกเลิกการแก้ → ออกได้โดยไม่ถาม
    await page.locator('#rfm-reset').click();
    await expect(page.locator('#rfm-dirty')).toHaveText('ยังไม่มีการแก้');
    await page.locator('#rfm-back').click();
    await expect(page).toHaveURL(/\/rfm$/);

    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, 'page scrolls sideways').toBeLessThanOrEqual(0);
  });
}
```

`#toast` and `.modal` are the same selectors `e2e/outreach.spec.ts` uses. On mobile the topbar shows `.lbl-short` ("← กลับ"), which is still `#rfm-back`.

- [ ] **Step 2: Add the page to the mobile check**

`e2e/mobile-fit.spec.ts:7`:

```ts
const PAGES = ['/leads', '/mine', '/pool', '/rfm', '/rfm/settings', '/outreach', '/campaigns/bebeplay', '/campaigns/hosttail', '/dashboard', '/setup'];
```

- [ ] **Step 3: Run the e2e tests**

Run: `npx playwright test e2e/rfm-settings.spec.ts e2e/rfm.spec.ts e2e/mobile-fit.spec.ts`
Expected: PASS. If `mobile-fit` flags the rule inputs as shorter than 44 px, fix the CSS (the `@media (max-width: 760px)` rule from Task 7 Step 5), not the test.

Then the whole suite: `npm run test:e2e`. Known failures that are not caused by this plan (do not fix here, list them in the hand-over): `leads page matches the prototype`, `send-outreach-*` / `outreach-*` screenshots. Any other failure must be fixed.
After e2e: `npm run build && npm run check:fixtures` (e2e overwrites `.next`).

- [ ] **Step 4: Commit**

```bash
git add e2e/rfm-settings.spec.ts e2e/mobile-fit.spec.ts
git commit -m "test(e2e): RFM settings page" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Docs, final checks, hand-over

**Files:**
- Modify: `CLAUDE.md`, `docs/DATABASE.md`, `docs/superpowers/specs/2026-11-26-rfm-page-design.md`

- [ ] **Step 1: `CLAUDE.md`**

- Architecture block: `(app)/leads|mine|pool|rfm|dashboard|setup/page.tsx` → add `rfm/settings`; `rfm/` component line → `RfmPage (/rfm), RfmMap, RfmActionCard, RfmSettingsPage (/rfm/settings), RfmSaveModal, useLeaveGuard`.
- In the migration list, after the `20261126150000_dsales_rfm_config.sql` entry, add:

```markdown
  - `20261127100000_dsales_rfm_config_save.sql` — **หน้าตั้งค่า RFM `/rfm/settings` (หัวหน้า):** `dsales_rfm_config_parse(p_segments)` (ภายใน) ตรวจ jsonb รูปแบบเดียวกับ `dsales_rfm_config_get` → `invalid_rfm_config: not_array | type | keys | range | text_length | template` (ลำดับ/ชื่อกลุ่ม/Lost แก้ไม่ได้, ช่วงของ Lost ไม่ถูกใช้, ข้อความ trim, tone ≤ 40, behavior/action ≤ 500, template ต้องเป็นของแบรนด์นั้น) · `dsales_rfm_config_preview(p_segments)` ไม่เขียนข้อมูล คืน `n_now` / `n_after` ต่อกลุ่มของลูกค้าทั้งทีมที่มีกลุ่ม ไม่รวม CS-B2B (= `dsales_rfm_map('team')`) · `dsales_rfm_config_save(p_segments)` ล็อก `dsales_refresh_customer_base` แบบไม่รอ (cron กำลังรัน = `rfm_busy`) → เขียนเฉพาะกลุ่มที่เปลี่ยน → `dsales_rfm_apply()` → `{config, moved}` · เว็บ: กติกาตรวจฝั่งเว็บ `lib/domain/rfmSettings.ts` (ต้องตรงกับ SQL), action `setRfmConfig` · template เริ่มต้น / `no_outreach` เก็บแล้วแต่ยังไม่มีผลจนกว่าแผน 3; test `33_rfm_config_save.sql`
```

- In the `20261126150000` entry, replace "ยังไม่มีหน้าตั้งค่า (แผน 2) และยังไม่บังคับ `no_outreach` (แผน 3) — แก้กติกาตอนนี้ต้อง update ตารางแล้วเรียก `dsales_rfm_apply()`" with "หน้าตั้งค่าอยู่ใน 20261127100000 · ยังไม่บังคับ `no_outreach` (แผน 3)".
- "งานค้าง" RFM bullet: remove `/rfm/settings`; keep no_outreach + default template (แผน 3) and the AI writer.

- [ ] **Step 2: `docs/DATABASE.md`**

Find the RFM section added by Plan 1 (`grep -n "dsales_rfm_config_get" docs/DATABASE.md`) and add the three functions with the same details as the CLAUDE.md entry (who may call them, what they return, the error codes).

- [ ] **Step 3: Spec**

In `docs/superpowers/specs/2026-11-26-rfm-page-design.md`:
- section 4.5: `33_rfm_no_outreach.sql` → `33_rfm_config_save.sql` (preview/save) and `34_rfm_no_outreach.sql`;
- section 8: after "แผน 2 = ข้อ 3 พร้อม RPC preview/save" add "(`docs/superpowers/plans/2026-11-27-rfm-page-plan-2.md`)".

- [ ] **Step 4: Final checks**

Run: `npm run typecheck && npm run lint && npm test && npm run build && npm run check:fixtures`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md docs/DATABASE.md docs/superpowers/specs/2026-11-26-rfm-page-design.md
git commit -m "docs: RFM settings page, preview and save RPCs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Hand-over**

Report: what was built, `save_ms` / `preview_ms` / `moved` from Task 2 Step 2, the test results (unit, e2e incl. known failures, SQL), and what is not verified (the page against real data after login, a real save on production).
Then ask, one question at a time and only when the previous one is answered: apply the migration (if Task 2 Step 3 was postponed) → push `feat/rfm-settings` + open a PR → merge.
The migration must be applied before the PR is merged: without it the settings page cannot load "ลูกค้าตอนนี้" (toast "Could not find the function dsales.dsales_rfm_config_preview…") and saving fails.

---

## Self-review notes

- Spec coverage: 4.3 preview/save + validation list → Tasks 1–2 (`forbidden`, every `invalid_rfm_config` case, Lost fallback fixed by the table, advisory lock); 5.1 route + topbar button + manager-only → Tasks 5, 7; 5.4 rules table / guidance form / preview before→after / confirm + `once` / leave warning / no reordering → Tasks 6–7; 5.5 `invalid_rfm_config` in `toThaiError` → Task 3; 5.6 fixture in-memory preview + toast on save → Tasks 4, 7; 7 unit (form validation) + e2e (`/rfm/settings` managers only, 390 px) → Tasks 4, 8. The "managers only" redirect for sales is not covered by e2e (the fixture user is a manager); it is the same three-line guard as `/setup`.
- Out of scope, on purpose: no_outreach enforcement and the default template in the send popup (Plan 3); the page says the two settings have no effect yet.
- Types used across tasks: `RfmSegJson` (Plan 1), `RfmPreviewRow { segment, n_now, n_after }`, `RfmSaveResult { config, moved }`, `rfmConfigJson`, `previewRfmConfig(segments: RfmSegJson[])`, `saveRfmConfig(segments: RfmSegJson[])`, `rfmConfigErrors(config, templates | null)`, `rfmChangedKeys(draft, saved)`, `rfmPreviewView(rows, config) → RfmPreviewLine[]`, `rfmPreviewLocal(points, saved, draft) → RfmPreviewRow[]`, `demoRfmPoints(customers, today)`, action `{ type: 'setRfmConfig'; config }`.
