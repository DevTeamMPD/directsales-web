# หน้า Template ข้อความ + หน้าตั้งค่าแบบแท็บ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** แยก Template ข้อความออกเป็นหน้า `/templates` (ระบุ "ใช้กับ" ลูกค้าเก่า/ลูกค้าใหม่ + ดูว่าถูกใช้ที่ไหน) และจัดหน้า `/setup` เป็น 3 แท็บที่อ่านง่าย (ทีม+tag, แคมเปญ, Worker)

**Architecture:** DB เพิ่มคอลัมน์ `dsales_templates.audience` + RPC `dsales_template_usage()` (schema `dsales` เท่านั้น) · logic ล้วนอยู่ใน `lib/domain/templates.ts` / `lib/domain/setup.ts` / `lib/domain/outreach.ts` พร้อม test · หน้าใหม่ `components/templates/` · การ์ด Worker ย้ายเป็น `components/setup/WorkerPanel.tsx` · ทีม+tag รวมเป็น `components/setup/TeamTab.tsx` · popup ส่งข้อความกรอง template ตาม audience ฝั่งเว็บ

**Tech Stack:** Next.js 15 App Router + React 19, TypeScript strict, Supabase (PostgreSQL 15, MCP `execute_sql` / `apply_migration`), Vitest, Playwright

**Spec:** `docs/superpowers/specs/2026-12-14-templates-page-setup-tabs-design.md` · แบบหน้าจอ: https://claude.ai/artifact/FLUTBn9xxwk7wXpcQm8w5C (artboard Main = `/templates`, Setup = แท็บทีม, SetupWorker = แท็บ Worker)

**Worktree:** `C:\Claude Ai\Directsale\directsales-web-templates` (branch `feat/templates-page` จาก `main` 9bd529b)

---

## กติกาที่ต้องทำตามทุก task (จาก `CLAUDE.md`)

- แก้ได้เฉพาะ schema `dsales` · RPC ใหม่: `security definer`, `set search_path = dsales, public`, เรียก `dsales.dsales_uid()`, `revoke … from public, anon`, `grant execute … to authenticated` · ห้าม grant ตาราง `dsales_templates` / `dsales_outreach_batches`
- SQL test: `begin;` … `rollback;` ใช้ `assert` · รันด้วย MCP `execute_sql` (project `nroyacasuchqniaiuirk`) ทีละ 1 ไฟล์ต่อ 1 ครั้ง · **ห้ามรัน `04_*` / `04b_*`**
- **ห้าม `apply_migration` เอง** — Task 2 จบที่ dry run แล้วหยุดถามผู้ใช้ (controller ถาม)
- สี/มุม/เงาใช้ตัวแปรใน `styles/tokens.css` เท่านั้น (มี `--fill-2`, `--scrim`, `--radius-sheet`, `--info`, `--info-soft`, `--ok`, `--bad`, `--muted`, `--fg-2`, `--accent`) · class อยู่ใน `styles/app.css` · มือถือ ≤ 760px จุดแตะ ≥ 44px
- TypeScript strict ห้าม `any` · ข้อความบนจอภาษาไทย
- Commit: ข้อความอังกฤษ conventional, `git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit`, จบด้วยบรรทัดว่าง + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` · **ห้าม push / merge** · ห้าม commit `.screens/`
- node_modules: ถ้า worktree ยังไม่มี ให้ทำ junction ก่อน (PowerShell): `New-Item -ItemType Junction -Path "C:\Claude Ai\Directsale\directsales-web-templates\node_modules" -Target "C:\Claude Ai\Directsale\directsales-web\node_modules"` (worktree อื่นของโปรเจกต์ใช้ junction แบบเดียวกัน)

## แผนผังไฟล์

| ไฟล์ | สร้าง/แก้ | หน้าที่ |
|---|---|---|
| `supabase/tests/37_template_audience.sql` | สร้าง | test ของ audience / list / save / usage / สิทธิ์ |
| `supabase/migrations/20261214100000_dsales_template_audience.sql` | สร้าง | คอลัมน์ audience + RPC ใหม่/แก้ |
| `lib/api/types.ts` | แก้ | `TemplateAudience`, `Template.audience`, `TemplateInput.audience`, `TemplateUsage`, `OutreachDemo.usage` |
| `lib/api/rpc.ts` (+ `rpc.test.ts`) | แก้ | `getTemplates(brand, audience?)`, `saveTemplate` ส่ง `p_audience`, `getTemplateUsage()` |
| `lib/api/errors.ts` (+ test) | แก้ | `invalid_audience` |
| `lib/fixtures/outreach.ts` | แก้ | audience ของ template ตัวอย่าง + template ลูกค้าใหม่ + usage |
| `lib/domain/templates.ts` (+ test) | สร้าง | กรอง/นับ/แทรกตัวแปร/ค่าตัวอย่าง/RFM/usage/ฟอร์ม |
| `lib/domain/outreach.ts` (+ test) | แก้ | `activeTemplates(…, audience?)`, ฟอร์ม Worker, แถบโหมดทดสอบ, ข้อความเพดาน LINE |
| `lib/domain/setup.ts` (+ test) | แก้ | แท็บของ `/setup` |
| `lib/routes.ts` (+ test), `lib/nav.ts` | แก้ | route `templates` + เมนู |
| `app/(app)/templates/page.tsx` | สร้าง | route หัวหน้าเท่านั้น |
| `components/templates/TemplatesPage.tsx`, `TemplateList.tsx`, `TemplateEditor.tsx` | สร้าง | หน้า `/templates` |
| `components/modals/SendOutreachModal.tsx`, `components/newLeads/NewLeadSendModal.tsx` | แก้ | กรอง audience |
| `components/setup/OutreachPanels.tsx` → `components/setup/WorkerPanel.tsx` | ย้าย+แก้ | เหลือแต่ Worker จัดหน้าใหม่ |
| `components/setup/TeamTab.tsx` | สร้าง | ทีม + tag รวมกัน |
| `components/setup/SetupPage.tsx`, `app/(app)/setup/page.tsx` | แก้ | แท็บ + Suspense |
| `styles/app.css` | แก้ | class ใหม่ `.tpl-*`, `.wk-*`, `.team-*`, `.setup*` |
| `e2e/outreach.spec.ts`, `e2e/new-leads.spec.ts`, `e2e/visual-parity.spec.ts`, `e2e/mobile-fit.spec.ts` + baseline | แก้ | เทสต์หน้าใหม่ |
| `CLAUDE.md`, `docs/DATABASE.md` | แก้ | เอกสาร |

---

### Task 1: SQL test `37_template_audience.sql` (ต้องล้มก่อน)

**Files:**
- Create: `supabase/tests/37_template_audience.sql`

- [ ] **Step 1: เขียน test**

```sql
-- template ใช้กับ ลูกค้าเก่า (customer) / ลูกค้าใหม่ (new_lead) + จำนวนชุดที่ใช้ส่ง (20261214100000)
begin;
do $$
declare
  v_admin uuid; v_sales uuid; v_c uuid; v_nl uuid; t jsonb; v_list jsonb; v_ok boolean; v_u jsonb; v_aud text[];
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_sales from auth.users where id not in (select user_id from dsales.dsales_members) limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_sales, 'sales', 'Test Sales 37', true);

  -- ค่าเริ่มต้น = ทั้ง 2 กลุ่ม (template เดิมทุกอันได้ค่านี้ตอน migration)
  insert into dsales.dsales_templates (brand, name, body, created_by) values ('bebeplay', 't37 default', 'x', v_admin) returning audience into v_aud;
  assert v_aud = array['customer', 'new_lead'], 'default audience = both';

  -- check constraint
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't37 e', 'x', v_admin, '{}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'empty audience rejected';
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't37 o', 'x', v_admin, '{other}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'unknown audience rejected';
  v_ok := false;
  begin insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't37 d', 'x', v_admin, '{customer,customer}');
  exception when check_violation then v_ok := true; end;
  assert v_ok, 'duplicate audience rejected';

  -- template ลูกค้าเก่าอย่างเดียว / ลูกค้าใหม่อย่างเดียว + ชุดส่ง 2 ชุด (customer + new_lead)
  insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't37 customer', 'x', v_admin, '{customer}') returning id into v_c;
  insert into dsales.dsales_templates (brand, name, body, created_by, audience) values ('bebeplay', 't37 new lead', 'x', v_admin, '{new_lead}') returning id into v_nl;
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total, kind) values (v_admin, v_nl, 'bebeplay', 1, 'new_lead');
  insert into dsales.dsales_outreach_batches (requested_by, template_id, brand, total, kind, created_at) values (v_admin, v_nl, 'bebeplay', 1, 'customer', now() + interval '1 minute');

  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- json คืน audience
  v_list := dsales.dsales_templates_list('bebeplay');
  assert (select e -> 'audience' from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text) = '["customer"]'::jsonb, 'json has audience';

  -- list กรอง audience
  v_list := dsales.dsales_templates_list('bebeplay', 'customer');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text), 'customer list has the customer template';
  assert not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'customer list hides new-lead-only template';
  v_list := dsales.dsales_templates_list(null, 'new_lead');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'new_lead list (every brand) has it';
  assert not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_c::text), 'new_lead list hides customer-only';
  v_ok := false;
  begin perform dsales.dsales_templates_list(null, 'other'); exception when others then v_ok := sqlerrm = 'invalid_audience'; end;
  assert v_ok, 'unknown audience filter -> invalid_audience';

  -- save: สร้างพร้อม audience, แก้แบบไม่ส่ง audience = คงเดิม, เรียงลำดับ + ตัดซ้ำ
  t := dsales.dsales_template_save(null, 'bebeplay', 't37 save', 'สวัสดี {ชื่อ}', true, array['new_lead']);
  assert t -> 'audience' = '["new_lead"]'::jsonb, 'create with audience';
  t := dsales.dsales_template_save((t ->> 'id')::uuid, 'bebeplay', 't37 save v2', 'สวัสดี', true);
  assert t -> 'audience' = '["new_lead"]'::jsonb and t ->> 'name' = 't37 save v2', '5-arg edit keeps audience';
  t := dsales.dsales_template_save((t ->> 'id')::uuid, 'bebeplay', 't37 save v3', 'สวัสดี', true, array['new_lead', 'customer', 'customer']);
  assert t -> 'audience' = '["customer", "new_lead"]'::jsonb, 'audience sorted + deduplicated';
  t := dsales.dsales_template_save(null, 'hosttail', 't37 both', 'x', true);
  assert t -> 'audience' = '["customer", "new_lead"]'::jsonb, 'create without audience = both';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'bebeplay', 'x', 'y', true, array['other']); exception when others then v_ok := sqlerrm = 'invalid_template'; end;
  assert v_ok, 'bad audience -> invalid_template';
  v_ok := false;
  begin perform dsales.dsales_template_save(null, 'bebeplay', 'x', 'y', true, array[]::text[]); exception when others then v_ok := sqlerrm = 'invalid_template'; end;
  assert v_ok, 'empty audience -> invalid_template';

  -- usage: นับทุก kind, last_used_at = ชุดล่าสุด, ไม่มีชุด = ไม่อยู่ในรายการ
  v_u := (select e from jsonb_array_elements(dsales.dsales_template_usage()) e where e ->> 'template_id' = v_nl::text);
  assert (v_u ->> 'batches')::int = 2, 'usage counts every kind';
  assert (v_u ->> 'last_used_at')::timestamptz > now(), 'last_used_at = newest batch';
  assert not exists (select 1 from jsonb_array_elements(dsales.dsales_template_usage()) e where e ->> 'template_id' = v_c::text), 'unused template not listed';

  -- เซลล์เรียก usage ไม่ได้
  perform set_config('request.jwt.claims', json_build_object('sub', v_sales, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_template_usage(); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'sales cannot read usage';
  v_list := dsales.dsales_templates_list('bebeplay', 'new_lead');
  assert exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = v_nl::text), 'sales sees active new-lead template';
  reset role;

  -- สิทธิ์ execute
  assert not has_function_privilege('anon', 'dsales.dsales_template_usage()', 'execute'), 'anon cannot call usage';
  assert has_function_privilege('authenticated', 'dsales.dsales_template_usage()', 'execute'), 'authenticated can call usage';
  assert not has_function_privilege('anon', 'dsales.dsales_template_save(uuid, text, text, text, boolean, text[])', 'execute'), 'anon cannot save';
  assert has_function_privilege('authenticated', 'dsales.dsales_templates_list(text, text)', 'execute'), 'authenticated can list';
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'dsales' and p.proname = 'dsales_template_save' and p.pronargs = 5), 'old 5-arg overload dropped';
  raise notice 'OK 37_template_audience';
end $$;
rollback;
```

- [ ] **Step 2: รันให้เห็นว่าล้ม**

MCP `execute_sql` (project `nroyacasuchqniaiuirk`) ด้วยเนื้อไฟล์ทั้งไฟล์
Expected: ERROR `column "audience" of relation "dsales_templates" does not exist` (ยังไม่มี migration)

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/37_template_audience.sql
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "test(db): template audience and usage" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Migration `dsales_template_audience` (dry run เท่านั้น)

**Files:**
- Create: `supabase/migrations/20261214100000_dsales_template_audience.sql`

- [ ] **Step 1: เขียน migration**

```sql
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
```

- [ ] **Step 2: Dry run**

MCP `execute_sql` ครั้งเดียว: `begin;` + เนื้อ migration ทั้งไฟล์ + เนื้อ `37_template_audience.sql` ที่ตัดบรรทัด `begin;` และ `rollback;` ออก + `rollback;`
Expected: สำเร็จ มี notice `OK 37_template_audience` (ถ้าล้มเพราะ lock timeout ให้รันซ้ำ)

- [ ] **Step 3: Dry run regression ของ template เดิม**

MCP `execute_sql`: `begin;` + migration + เนื้อ `supabase/tests/08b_templates.sql` (ตัด begin/rollback) + `rollback;`
Expected: notice `OK 08b_templates`

- [ ] **Step 4: Commit แล้วหยุด**

```bash
git add supabase/migrations/20261214100000_dsales_template_audience.sql
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(db): template audience and usage counts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

**หยุดตรงนี้ ห้าม `apply_migration`** — controller ถามผู้ใช้ก่อน (ทำ Task 3 เป็นต้นไปได้ระหว่างรอ เพราะเว็บใช้โหมด fixture) หลังผู้ใช้อนุญาต controller ทำ Task 2b

### Task 2b: Apply production (controller ทำหลังผู้ใช้อนุญาตเท่านั้น)

- [ ] `apply_migration` project `nroyacasuchqniaiuirk`, name `dsales_template_audience`, query = เนื้อไฟล์ migration
- [ ] `execute_sql` รัน `37_template_audience.sql` ทั้งไฟล์ → `OK 37_template_audience`
- [ ] regression ทีละไฟล์ (1 ไฟล์ต่อ 1 ครั้ง): `08b_templates.sql`, `08c_*`, `08d_*`, `08e_*`, `08f_*`, `08g_*`, `18_admin_send_on_behalf.sql`, `23_admin_view_as.sql`, `36_new_lead_follow.sql` (ใช้ชื่อไฟล์จริงจาก `ls supabase/tests/08*`) → ทุกไฟล์ `OK …`
- [ ] ตรวจ: `select audience, count(*) from dsales.dsales_templates group by 1;` → ทุกแถว `{customer,new_lead}`

---

### Task 3: Types, RPC wrapper, error, fixture

**Files:**
- Modify: `lib/api/types.ts:146-147` (Template / TemplateInput), `lib/api/types.ts:187-189` (OutreachDemo)
- Modify: `lib/api/rpc.ts:115-117`
- Modify: `lib/api/rpc.test.ts:97-104`
- Modify: `lib/api/errors.ts`, `lib/api/errors.test.ts`
- Modify: `lib/fixtures/outreach.ts:8-21`
- Modify: `lib/domain/newLeadFollow.test.ts:20` (literal `tpl`)

- [ ] **Step 1: แก้ test ของ rpc ก่อน** — แทน `it('templates: …')` ใน `lib/api/rpc.test.ts` (บรรทัด 97-104) ด้วย

```ts
  it('templates: list per brand / audience (null = every brand), save with audience, usage', async () => {
    await getTemplates('bebeplay');
    expect(rpc).toHaveBeenLastCalledWith('dsales_templates_list', { p_brand: 'bebeplay' });
    await getTemplates(null);
    expect(rpc).toHaveBeenLastCalledWith('dsales_templates_list', { p_brand: null });
    await getTemplates('hosttail', 'new_lead');
    expect(rpc).toHaveBeenLastCalledWith('dsales_templates_list', { p_brand: 'hosttail', p_audience: 'new_lead' });
    await saveTemplate({ id: null, brand: 'hosttail', name: '  ทักลูกค้าเก่า ', body: 'สวัสดี {ชื่อ}', active: true, audience: ['customer'] });
    expect(rpc).toHaveBeenLastCalledWith('dsales_template_save', {
      p_id: null, p_brand: 'hosttail', p_name: 'ทักลูกค้าเก่า', p_body: 'สวัสดี {ชื่อ}', p_active: true, p_audience: ['customer'],
    });
    await getTemplateUsage();
    expect(rpc).toHaveBeenLastCalledWith('dsales_template_usage', {});
  });
```

และเติม `getTemplateUsage` ใน import บรรทัด 8 (`getRfmConfig, getRfmMap, getTemplateUsage, getTemplates, …`)
(wrapper ที่ไม่มีอาร์กิวเมนต์ในไฟล์นี้ส่ง `{}` เสมอ เช่น `getWorkerStatus`)

เติมใน `lib/api/errors.test.ts` (ต่อจากบรรทัดของ `invalid_stage`):

```ts
    expect(toThaiError('P0001: invalid_audience')).toBe('กลุ่มลูกค้าของ template ไม่ถูกต้อง');
```

- [ ] **Step 2: รันให้ล้ม**

Run: `npx vitest run lib/api/rpc.test.ts lib/api/errors.test.ts`
Expected: FAIL (`getTemplateUsage` ไม่มี export / ข้อความ invalid_audience ไม่ตรง)

- [ ] **Step 3: แก้ types** — `lib/api/types.ts` แทน 2 บรรทัด `Template` / `TemplateInput` ด้วย

```ts
/** template ใช้กับ: customer = Direct Sale (ลูกค้าเก่า), new_lead = แท็บลูกค้าใหม่ (20261214100000) */
export type TemplateAudience = 'customer' | 'new_lead';
export interface Template { id: string; brand: Brand; name: string; body: string; active: boolean; audience: TemplateAudience[]; updated_at: string | null }
export interface TemplateInput { id: string | null; brand: Brand; name: string; body: string; active: boolean; audience: TemplateAudience[] }
/** แถวของ dsales_template_usage (หัวหน้า): จำนวนชุดส่งทุก kind + ใช้ล่าสุด · template ที่ไม่เคยใช้ไม่อยู่ในรายการ */
export interface TemplateUsage { template_id: string; batches: number | string; last_used_at: string | null }
```

และ `OutreachDemo`:

```ts
export interface OutreachDemo {
  templates: Template[]; usage: TemplateUsage[]; batches: BatchRow[]; details: Record<string, BatchDetail>; worker: WorkerStatus; rooms: WorkerRoom[];
}
```

- [ ] **Step 4: แก้ rpc** — `lib/api/rpc.ts` แทนบรรทัด 115-117 ด้วย (และเติม `TemplateAudience, TemplateUsage` ใน import type บรรทัด 9)

```ts
/** audience = กรอง template ที่ใช้กับกลุ่มนั้น (ไม่ส่ง = ทุกกลุ่ม) */
export const getTemplates = (brand: Brand | null, audience?: TemplateAudience) =>
  call<Template[]>('dsales_templates_list', { p_brand: brand || null, ...(audience ? { p_audience: audience } : {}) });
export const saveTemplate = (t: TemplateInput) =>
  call<Template>('dsales_template_save', {
    p_id: t.id, p_brand: t.brand, p_name: t.name.trim(), p_body: t.body, p_active: t.active, p_audience: t.audience,
  });
export const getTemplateUsage = () => call<TemplateUsage[]>('dsales_template_usage', {});
```


- [ ] **Step 5: แก้ errors** — `lib/api/errors.ts` เติมใต้ `invalid_template`:

```ts
  invalid_audience: 'กลุ่มลูกค้าของ template ไม่ถูกต้อง',
```

- [ ] **Step 6: แก้ fixture** — `lib/fixtures/outreach.ts` แทน `templates: [ … ],` ทั้งก้อน (บรรทัด 8-21) ด้วย

```ts
  templates: [
    {
      id: 'tpl-bebe-1', brand: 'bebeplay', name: 'ทักลูกค้าเก่า 6 เดือน', active: true, audience: ['customer', 'new_lead'], updated_at: '2026-11-03T03:00:00Z',
      body: 'สวัสดีค่ะ {ชื่อ} 😊 แอดมิน {ร้าน} เองค่ะ\nเห็นว่าเคยสั่ง {สินค้าล่าสุด} ไว้ ตอนนี้มีโปรสำหรับลูกค้าเดิม ลด 10% สนใจดูรายละเอียดไหมคะ',
    },
    {
      id: 'tpl-bebe-2', brand: 'bebeplay', name: 'โปรเตียงเด็ก (ปิดแล้ว)', active: false, audience: ['customer'], updated_at: '2026-10-20T03:00:00Z',
      body: 'สวัสดีค่ะ {ชื่อ} โปรเตียงเด็กเดือนนี้ลดพิเศษค่ะ',
    },
    {
      id: 'tpl-bebe-3', brand: 'bebeplay', name: 'ทักลูกค้าจากโฆษณา', active: true, audience: ['new_lead'], updated_at: '2026-11-02T05:00:00Z',
      body: 'สวัสดีค่ะ {ชื่อ} ขอบคุณที่สนใจ {โฆษณา} นะคะ แอดมิน {ร้าน} ส่งรายละเอียดให้ได้เลยค่ะ',
    },
    {
      id: 'tpl-host-1', brand: 'hosttail', name: 'ทาสแมวกลับมาซื้อ', active: true, audience: ['customer'], updated_at: '2026-11-02T03:00:00Z',
      body: 'สวัสดีครับ {ชื่อ} จาก {ร้าน} ครับ น้อง ๆ ใช้ {สินค้าล่าสุด} เป็นยังไงบ้างครับ ตอนนี้มีทรายแมวแถมถุงขยะครับ',
    },
  ],
  usage: [
    { template_id: 'tpl-bebe-1', batches: 2, last_used_at: '2026-11-04T02:15:00Z' },
    { template_id: 'tpl-host-1', batches: 1, last_used_at: '2026-11-03T07:40:00Z' },
  ],
```

- [ ] **Step 7: แก้ test literal** — `lib/domain/newLeadFollow.test.ts` บรรทัด 20 ใน object ของ `tpl` เติม `audience: ['customer', 'new_lead'],` ต่อจาก `active`

- [ ] **Step 8: รันให้ผ่าน + typecheck**

Run: `npx vitest run lib/api lib/fixtures lib/domain/newLeadFollow.test.ts` → PASS
Run: `npm run typecheck` → ที่ยังฟ้องได้คือ `components/setup/OutreachPanels.tsx` (`saveTemplate` ไม่มี audience) — แก้ชั่วคราวในบรรทัด `const t = await saveTemplate({ ...input, brand });` เป็น `const t = await saveTemplate({ ...input, brand, audience: all?.find((x) => x.id === input.id)?.audience ?? ['customer', 'new_lead'] });` (ไฟล์นี้ถูกเขียนใหม่ใน Task 9) แล้ว typecheck ต้องผ่าน

- [ ] **Step 9: Commit**

```bash
git add lib/api lib/fixtures/outreach.ts lib/domain/newLeadFollow.test.ts components/setup/OutreachPanels.tsx
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): template audience in types, rpc and fixtures" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `lib/domain/templates.ts` + `activeTemplates` ตาม audience

**Files:**
- Create: `lib/domain/templates.ts`, `lib/domain/templates.test.ts`
- Modify: `lib/domain/outreach.ts:342` (`activeTemplates`), `lib/domain/outreach.test.ts` (describe `templates`)

- [ ] **Step 1: เขียน test** — `lib/domain/templates.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { Template } from '@/lib/api/types';
import { DEFAULT_RFM_CONFIG } from '@/lib/domain/rfm';
import {
  audienceOf, brandCounts, emptyForm, emptyText, filterTemplates, formDirty, formOf, insertVar, previewValues, rfmDefaults, toggleAudience,
  usageFor, validateTemplateForm,
} from './templates';

const t = (o: Partial<Template>): Template => ({
  id: 'x', brand: 'bebeplay', name: 'n', body: 'b', active: true, audience: ['customer', 'new_lead'], updated_at: null, ...o,
});
const TS: Template[] = [
  t({ id: 'b2', name: 'ข', body: 'โปรเตียง', active: false, audience: ['customer'] }),
  t({ id: 'h1', brand: 'hosttail', name: 'ก', body: 'ทรายแมว', audience: ['customer'] }),
  t({ id: 'b1', name: 'ก', body: 'สวัสดี {ชื่อ}' }),
  t({ id: 'b3', name: 'ค', body: 'โฆษณา', audience: ['new_lead'] }),
];
const ALL = { brand: 'all', q: '', audience: 'all', status: 'all' } as const;

describe('templates page', () => {
  it('audienceOf: missing audience = both', () => {
    expect(audienceOf({ audience: [] })).toEqual(['customer', 'new_lead']);
    expect(audienceOf({ audience: ['new_lead'] })).toEqual(['new_lead']);
  });

  it('filterTemplates: brand, audience, status, search; sorted by brand then name', () => {
    expect(filterTemplates(TS, ALL).map((x) => x.id)).toEqual(['b1', 'b2', 'b3', 'h1']);
    expect(filterTemplates(TS, { ...ALL, brand: 'hosttail' }).map((x) => x.id)).toEqual(['h1']);
    expect(filterTemplates(TS, { ...ALL, audience: 'new_lead' }).map((x) => x.id)).toEqual(['b1', 'b3']);
    expect(filterTemplates(TS, { ...ALL, status: 'inactive' }).map((x) => x.id)).toEqual(['b2']);
    expect(filterTemplates(TS, { ...ALL, status: 'active' }).map((x) => x.id)).toEqual(['b1', 'b3', 'h1']);
    expect(filterTemplates(TS, { ...ALL, q: ' แมว ' }).map((x) => x.id)).toEqual(['h1']);
    expect(filterTemplates(TS, { ...ALL, q: '{ชื่อ}' }).map((x) => x.id)).toEqual(['b1']);
  });

  it('brandCounts / emptyText', () => {
    expect(brandCounts(TS)).toEqual({ all: 4, bebeplay: 3, hosttail: 1 });
    expect(emptyText([], { ...ALL, brand: 'hosttail' })).toBe('ยังไม่มี template ของ Hosttail');
    expect(emptyText([], ALL)).toBe('ยังไม่มี template');
    expect(emptyText(TS, { ...ALL, q: 'ไม่มีคำนี้' })).toBe('ไม่มี template ที่ตรงกับตัวกรอง');
  });

  it('insertVar: at the caret, replacing a selection', () => {
    expect(insertVar('สวัสดี  ครับ', 7, 7, '{ชื่อ}')).toEqual({ text: 'สวัสดี {ชื่อ} ครับ', caret: 13 });
    expect(insertVar('ab', 0, 2, '{ร้าน}')).toEqual({ text: '{ร้าน}', caret: 6 });
    expect(insertVar('ab', 9, 9, 'X')).toEqual({ text: 'abX', caret: 3 });
  });

  it('previewValues: old customers have no ad, new leads have no last product', () => {
    expect(previewValues('customer')).toMatchObject({ name: 'คุณสมใจ', product: 'เตียงนอนเด็กรุ่นคลาสสิก', ad: '' });
    expect(previewValues('new_lead')).toMatchObject({ name: 'คุณสมใจ', product: '', ad: 'VDO น้องอคิณ' });
  });

  it('rfmDefaults: segments using the template as their default, per brand', () => {
    const cfg = DEFAULT_RFM_CONFIG.map((s) =>
      s.key === 'Champion' ? { ...s, templateBebeplay: 'b1' } : s.key === 'Lost' ? { ...s, templateHosttail: 'b1', templateBebeplay: 'b1' } : s);
    expect(rfmDefaults(cfg, 'b1')).toEqual([
      { segment: 'Champion', brand: 'bebeplay' }, { segment: 'Lost', brand: 'bebeplay' }, { segment: 'Lost', brand: 'hosttail' },
    ]);
    expect(rfmDefaults(cfg, 'zz')).toEqual([]);
  });

  it('usageFor: number from string, null when never used', () => {
    expect(usageFor([{ template_id: 'b1', batches: '18', last_used_at: '2026-11-04T02:15:00Z' }], 'b1')).toEqual({ batches: 18, lastUsedAt: '2026-11-04T02:15:00Z' });
    expect(usageFor([], 'b1')).toBeNull();
  });

  it('form: empty / from template / dirty / audience toggle / validation', () => {
    const e = emptyForm('hosttail');
    expect(e).toEqual({ id: null, brand: 'hosttail', name: '', body: '', active: true, audience: ['customer', 'new_lead'], updatedAt: null });
    const f = formOf(TS[0]);
    expect(f).toMatchObject({ id: 'b2', brand: 'bebeplay', active: false, audience: ['customer'] });
    expect(formDirty(f, f)).toBe(false);
    expect(formDirty({ ...f, name: 'x' }, f)).toBe(true);
    expect(formDirty({ ...f, audience: ['customer', 'new_lead'] }, f)).toBe(true);
    expect(toggleAudience(['customer'], 'new_lead')).toEqual(['customer', 'new_lead']);
    expect(toggleAudience(['new_lead'], 'customer')).toEqual(['customer', 'new_lead']);
    expect(toggleAudience(['customer', 'new_lead'], 'customer')).toEqual(['new_lead']);
    expect(validateTemplateForm({ ...e, body: 'x' })).toBe('ใส่ชื่อ template');
    expect(validateTemplateForm({ ...e, name: 'x' })).toBe('ใส่ข้อความของ template');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y', audience: [] })).toBe('เลือกอย่างน้อย 1 กลุ่ม');
    expect(validateTemplateForm({ ...e, name: 'x'.repeat(101), body: 'y' })).toBe('ชื่อ template ยาวเกิน 100 ตัวอักษร');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y'.repeat(2001) })).toBe('ข้อความยาวเกิน 2000 ตัวอักษร');
    expect(validateTemplateForm({ ...e, name: 'x', body: 'y' })).toBeNull();
  });
});
```

เติมใน `lib/domain/outreach.test.ts` ภายใน `describe('templates', …)` (บรรทัด 171) และเติม `activeTemplates` ใน import ถ้ายังไม่มี:

```ts
  it('activeTemplates: brand + active, and the audience when given', () => {
    const base = { body: 'b', updated_at: null };
    const ts = [
      { ...base, id: 'a', brand: 'bebeplay' as const, name: 'a', active: true, audience: ['customer' as const] },
      { ...base, id: 'b', brand: 'bebeplay' as const, name: 'b', active: true, audience: ['new_lead' as const] },
      { ...base, id: 'c', brand: 'bebeplay' as const, name: 'c', active: false, audience: ['customer' as const, 'new_lead' as const] },
      { ...base, id: 'd', brand: 'hosttail' as const, name: 'd', active: true, audience: ['customer' as const] },
    ];
    expect(activeTemplates(ts, 'bebeplay').map((t) => t.id)).toEqual(['a', 'b']);
    expect(activeTemplates(ts, 'bebeplay', 'customer').map((t) => t.id)).toEqual(['a']);
    expect(activeTemplates(ts, 'bebeplay', 'new_lead').map((t) => t.id)).toEqual(['b']);
  });
```

- [ ] **Step 2: รันให้ล้ม**

Run: `npx vitest run lib/domain/templates.test.ts lib/domain/outreach.test.ts`
Expected: FAIL (`./templates` หาไม่เจอ, activeTemplates ไม่กรอง audience)

- [ ] **Step 3: เขียน `lib/domain/templates.ts`**

```ts
import type { Template, TemplateAudience, TemplateUsage } from '@/lib/api/types';
import { BRAND, type Brand } from '@/lib/constants';
import type { RfmSeg } from '@/lib/domain/rfm';
import { SAMPLE_VALUES, validateTemplate, type TemplateValues } from './outreach';

// หน้า /templates (spec 2026-12-14 ข้อ 4) — ฟังก์ชันล้วน

export const AUDIENCES: ReadonlyArray<TemplateAudience> = ['customer', 'new_lead'];
export const AUDIENCE_LABEL: Readonly<Record<TemplateAudience, string>> = { customer: 'ลูกค้าเก่า', new_lead: 'ลูกค้าใหม่' };
export const NAME_MAX = 100;
export const BODY_MAX = 2000;

/** ไม่มี audience (ข้อมูลก่อน migration) = ใช้ได้ทั้ง 2 กลุ่ม */
export const audienceOf = (t: Pick<Template, 'audience'>): TemplateAudience[] => (t.audience?.length ? [...t.audience] : [...AUDIENCES]);

export type BrandScope = Brand | 'all';
export type AudienceFilter = TemplateAudience | 'all';
export type StatusFilter = 'all' | 'active' | 'inactive';
export interface TemplateFilter { brand: BrandScope; q: string; audience: AudienceFilter; status: StatusFilter }
export const defaultFilter = (brand: BrandScope): TemplateFilter => ({ brand, q: '', audience: 'all', status: 'all' });

/** กรองตามแบรนด์ / กลุ่ม / สถานะ / คำค้นในชื่อหรือข้อความ แล้วเรียงตามแบรนด์ → ชื่อ */
export function filterTemplates(ts: ReadonlyArray<Template>, f: TemplateFilter): Template[] {
  const q = f.q.trim().toLowerCase();
  return ts
    .filter((t) => (f.brand === 'all' || t.brand === f.brand)
      && (f.audience === 'all' || audienceOf(t).includes(f.audience))
      && (f.status === 'all' || (f.status === 'active') === t.active)
      && (!q || t.name.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name, 'th'));
}

export const brandCounts = (ts: ReadonlyArray<Template>): Record<BrandScope, number> => ({
  all: ts.length, bebeplay: ts.filter((t) => t.brand === 'bebeplay').length, hosttail: ts.filter((t) => t.brand === 'hosttail').length,
});

/** ข้อความตอนรายการว่าง: แบรนด์นั้นยังไม่มีเลย / มีแต่ไม่ตรงตัวกรอง */
export function emptyText(ts: ReadonlyArray<Template>, f: TemplateFilter): string {
  const inBrand = ts.filter((t) => f.brand === 'all' || t.brand === f.brand);
  if (inBrand.length) return 'ไม่มี template ที่ตรงกับตัวกรอง';
  return f.brand === 'all' ? 'ยังไม่มี template' : `ยังไม่มี template ของ ${BRAND[f.brand]}`;
}

/** แทรก token แทนช่วงที่เลือก [start, end) แล้วคืนตำแหน่ง cursor ใหม่ (ช่วงเกินความยาว = ต่อท้าย) */
export function insertVar(text: string, start: number, end: number, token: string): { text: string; caret: number } {
  const s = Math.min(Math.max(start, 0), text.length);
  const e = Math.min(Math.max(end, s), text.length);
  return { text: text.slice(0, s) + token + text.slice(e), caret: s + token.length };
}

/** ค่าตัวอย่างของ preview: ลูกค้าเก่าไม่มีชื่อโฆษณา, ลูกค้าใหม่ไม่มีสินค้าล่าสุด (เหมือนตอนส่งจริง) */
export const previewValues = (a: TemplateAudience): TemplateValues =>
  a === 'customer' ? { ...SAMPLE_VALUES, ad: '' } : { ...SAMPLE_VALUES, product: '' };

/** กลุ่ม RFM ที่ตั้ง template นี้เป็นค่าเริ่มต้น (ต่อแบรนด์) ตามลำดับกลุ่ม */
export function rfmDefaults(config: ReadonlyArray<RfmSeg>, id: string): { segment: string; brand: Brand }[] {
  const out: { segment: string; brand: Brand }[] = [];
  for (const s of config) {
    if (s.templateBebeplay === id) out.push({ segment: s.key, brand: 'bebeplay' });
    if (s.templateHosttail === id) out.push({ segment: s.key, brand: 'hosttail' });
  }
  return out;
}

export function usageFor(usage: ReadonlyArray<TemplateUsage>, id: string): { batches: number; lastUsedAt: string | null } | null {
  const u = usage.find((x) => x.template_id === id);
  return u ? { batches: Number(u.batches) || 0, lastUsedAt: u.last_used_at } : null;
}

export interface TplForm { id: string | null; brand: Brand; name: string; body: string; active: boolean; audience: TemplateAudience[]; updatedAt: string | null }
export const emptyForm = (brand: Brand): TplForm => ({ id: null, brand, name: '', body: '', active: true, audience: [...AUDIENCES], updatedAt: null });
export const formOf = (t: Template): TplForm => ({
  id: t.id, brand: t.brand, name: t.name, body: t.body, active: t.active, audience: audienceOf(t), updatedAt: t.updated_at,
});

/** มีการแก้ที่ยังไม่บันทึก (ไม่นับ updatedAt) */
export const formDirty = (f: TplForm, base: TplForm): boolean =>
  f.id !== base.id || f.brand !== base.brand || f.name !== base.name || f.body !== base.body || f.active !== base.active
  || f.audience.join(',') !== base.audience.join(',');

/** สลับกลุ่ม คงลำดับ customer → new_lead */
export const toggleAudience = (list: ReadonlyArray<TemplateAudience>, a: TemplateAudience): TemplateAudience[] =>
  AUDIENCES.filter((x) => (x === a ? !list.includes(a) : list.includes(x)));

export function validateTemplateForm(f: Pick<TplForm, 'name' | 'body' | 'audience'>): string | null {
  const v = validateTemplate(f.name, f.body);
  if (v) return v;
  if (f.name.trim().length > NAME_MAX) return `ชื่อ template ยาวเกิน ${NAME_MAX} ตัวอักษร`;
  if (f.body.trim().length > BODY_MAX) return `ข้อความยาวเกิน ${BODY_MAX} ตัวอักษร`;
  if (!f.audience.length) return 'เลือกอย่างน้อย 1 กลุ่ม';
  return null;
}
```

- [ ] **Step 4: แก้ `activeTemplates`** — `lib/domain/outreach.ts` บรรทัด 342 แทนด้วย (เติม `TemplateAudience` ใน import type ของไฟล์)

```ts
/** template ที่เปิดใช้ของแบรนด์นั้น · audience = เฉพาะที่ใช้กับกลุ่มนั้น (ไม่มี audience = ใช้ได้ทุกกลุ่ม) */
export const activeTemplates = (ts: ReadonlyArray<Template>, brand: Brand, audience?: TemplateAudience): Template[] =>
  ts.filter((t) => t.brand === brand && t.active && (!audience || !t.audience?.length || t.audience.includes(audience)));
```

- [ ] **Step 5: รันให้ผ่าน**

Run: `npx vitest run lib/domain/templates.test.ts lib/domain/outreach.test.ts` → PASS
Run: `npm run typecheck` → ผ่าน

- [ ] **Step 6: Commit**

```bash
git add lib/domain/templates.ts lib/domain/templates.test.ts lib/domain/outreach.ts lib/domain/outreach.test.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): template list, form and preview helpers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: helper ของแท็บตั้งค่า + ฟอร์ม Worker

**Files:**
- Modify: `lib/domain/setup.ts` (ต่อท้ายไฟล์), `lib/domain/setup.test.ts`
- Modify: `lib/domain/outreach.ts` (ต่อจาก `validateSettings` บรรทัด ~304), `lib/domain/outreach.test.ts`

- [ ] **Step 1: เขียน test**

ต่อท้าย `lib/domain/setup.test.ts` (เติม import `setupTabFromSearch, setupTabSearch, SETUP_TABS` จาก `./setup`):

```ts
describe('setup tabs', () => {
  it('tab from the query (default team)', () => {
    expect(setupTabFromSearch('')).toBe('team');
    expect(setupTabFromSearch('?tab=worker')).toBe('worker');
    expect(setupTabFromSearch('tab=campaigns&x=1')).toBe('campaigns');
    expect(setupTabFromSearch('?tab=templates')).toBe('team');
  });
  it('query for a tab keeps other params; team removes tab', () => {
    expect(setupTabSearch('worker', '')).toBe('?tab=worker');
    expect(setupTabSearch('team', '?tab=worker&x=1')).toBe('?x=1');
    expect(setupTabSearch('team', '?tab=worker')).toBe('');
  });
  it('labels: long on desktop, short on phones', () => {
    expect(SETUP_TABS.map((t) => [t.key, t.long, t.short])).toEqual([
      ['team', 'ทีมเซลล์ + tag JST', 'ทีม'], ['campaigns', 'แคมเปญ', 'แคมเปญ'], ['worker', 'Worker ส่งข้อความ', 'Worker'],
    ]);
  });
});
```

ต่อท้าย `lib/domain/outreach.test.ts` (เติม import `lineCapText, testModeBanner, workerForm, workerFormChanges`):

```ts
describe('worker tab', () => {
  const s: WorkerStatus = {
    primary: 'office-1', workers: [], queue: { queued: 1, sending: 0, sent_last_hour: 2, line_sent_this_month: 14 },
    settings: { interval_seconds: 30, line_monthly_cap: 0, test_mode: true, test_ms_ids: [900001, 900002], max_batch: 50 },
  };
  it('workerForm + number of unsaved changes', () => {
    const f = workerForm(s);
    expect(f).toEqual({ interval: '30', lineCap: '0', testMode: true, testMsIds: [900001, 900002] });
    expect(workerFormChanges(f, f)).toBe(0);
    expect(workerFormChanges({ ...f, interval: '45', testMsIds: [900002, 900001] }, f)).toBe(2);
    expect(workerFormChanges({ ...f, lineCap: '100', testMode: false }, f)).toBe(2);
    expect(workerFormChanges({ ...f, interval: ' 30 ' }, f)).toBe(0);
  });
  it('test-mode banner', () => {
    const label = (id: number) => `ห้อง ${id}`;
    expect(testModeBanner(s, label)).toBe('โหมดทดสอบเปิดอยู่ · ข้อความทุกอันส่งไปห้องทดสอบ ห้อง 900001 ยังไม่ถึงลูกค้าจริง');
    expect(testModeBanner({ ...s, settings: { ...s.settings, test_ms_ids: [] } }, label)).toBe('โหมดทดสอบเปิดอยู่ · ยังไม่ได้เลือกห้องทดสอบ — จะไม่ส่งข้อความใด ๆ');
    expect(testModeBanner({ ...s, settings: { ...s.settings, test_mode: false } }, label)).toBeNull();
  });
  it('LINE this month against the cap', () => {
    expect(lineCapText(14, 0)).toBe('14 / ไม่จำกัด');
    expect(lineCapText(1200, 1500)).toBe('1,200 / 1,500');
  });
});
```

เติม `import type { WorkerStatus } from '@/lib/api/types';` บนสุดของไฟล์ถ้ายังไม่มี

- [ ] **Step 2: รันให้ล้ม**

Run: `npx vitest run lib/domain/setup.test.ts lib/domain/outreach.test.ts` → FAIL (ยังไม่มีฟังก์ชัน)

- [ ] **Step 3: เขียนโค้ด** — ต่อท้าย `lib/domain/setup.ts`:

```ts
/* ---------- แท็บของ /setup (spec 2026-12-14 ข้อ 6) ---------- */
export type SetupTab = 'team' | 'campaigns' | 'worker';
export const SETUP_TABS: ReadonlyArray<{ key: SetupTab; long: string; short: string }> = [
  { key: 'team', long: 'ทีมเซลล์ + tag JST', short: 'ทีม' },
  { key: 'campaigns', long: 'แคมเปญ', short: 'แคมเปญ' },
  { key: 'worker', long: 'Worker ส่งข้อความ', short: 'Worker' },
];
export function setupTabFromSearch(search: string): SetupTab {
  const t = new URLSearchParams(search).get('tab');
  return t === 'campaigns' || t === 'worker' ? t : 'team';
}
/** query ของแท็บ: แก้เฉพาะ tab (ทีม = ลบ tab) */
export function setupTabSearch(tab: SetupTab, search: string): string {
  const q = new URLSearchParams(search);
  if (tab === 'team') q.delete('tab');
  else q.set('tab', tab);
  const s = q.toString();
  return s ? `?${s}` : '';
}
```

ต่อจาก `validateSettings` ใน `lib/domain/outreach.ts`:

```ts
/** ฟอร์มตั้งค่า worker (ระยะห่าง, เพดาน LINE, โหมดทดสอบ, ห้องทดสอบ — ลำดับห้องมีผล: ห้องแรก = ห้องที่ส่ง) */
export interface WorkerForm extends SettingsForm { testMode: boolean; testMsIds: number[] }
export const workerForm = (s: WorkerStatus): WorkerForm => ({
  interval: String(s.settings.interval_seconds), lineCap: String(s.settings.line_monthly_cap),
  testMode: !!s.settings.test_mode, testMsIds: [...(s.settings.test_ms_ids ?? [])],
});
/** จำนวนส่วนที่ต่างจากค่าที่บันทึกไว้ (แสดง "ยังไม่ได้บันทึก N รายการ") */
export function workerFormChanges(f: WorkerForm, saved: WorkerForm): number {
  return [
    f.interval.trim() !== saved.interval.trim(), f.lineCap.trim() !== saved.lineCap.trim(), f.testMode !== saved.testMode,
    f.testMsIds.join(',') !== saved.testMsIds.join(','),
  ].filter(Boolean).length;
}
/** แถบเตือนบนแท็บ Worker ตอนโหมดทดสอบเปิด (ปิด = null) */
export function testModeBanner(s: WorkerStatus, label: (msId: number) => string): string | null {
  if (!s.settings.test_mode) return null;
  const first = s.settings.test_ms_ids?.[0];
  return first === undefined
    ? 'โหมดทดสอบเปิดอยู่ · ยังไม่ได้เลือกห้องทดสอบ — จะไม่ส่งข้อความใด ๆ'
    : `โหมดทดสอบเปิดอยู่ · ข้อความทุกอันส่งไปห้องทดสอบ ${label(first)} ยังไม่ถึงลูกค้าจริง`;
}
export const lineCapText = (sent: number, cap: number): string =>
  `${Number(sent || 0).toLocaleString('th-TH')} / ${cap > 0 ? cap.toLocaleString('th-TH') : 'ไม่จำกัด'}`;
```

(`WorkerStatus` import อยู่ในไฟล์แล้ว)

- [ ] **Step 4: รันให้ผ่าน**

Run: `npx vitest run lib/domain` → PASS · `npm run typecheck` → ผ่าน

- [ ] **Step 5: Commit**

```bash
git add lib/domain/setup.ts lib/domain/setup.test.ts lib/domain/outreach.ts lib/domain/outreach.test.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): setup tab and worker form helpers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Route `/templates` + เมนู Tool

**Files:**
- Modify: `lib/routes.ts`, `lib/routes.test.ts`, `lib/nav.ts`
- Create: `app/(app)/templates/page.tsx`

- [ ] **Step 1: เขียน test** — เติมใน `lib/routes.test.ts` ต่อจากบรรทัด `routeMeta('/setup', …)` (บรรทัด 18)

```ts
    expect(routeKey('/templates')).toBe('templates');
    expect(routeMeta('/templates', [])).toEqual({
      key: 'templates', title: 'Template ข้อความ', sub: 'ข้อความสำเร็จรูปที่ใช้ส่งผ่าน JST · เซลล์เห็นเฉพาะ template ที่เปิดใช้',
    });
```

- [ ] **Step 2: รันให้ล้ม** — `npx vitest run lib/routes.test.ts` → FAIL

- [ ] **Step 3: แก้ `lib/routes.ts`**

```ts
export type RouteKey = 'leads' | 'mine' | 'pool' | 'rfm' | 'outreach' | 'campaign-bebeplay' | 'campaign-hosttail' | 'dashboard' | 'setup' | 'templates';
```

ใน `PATH_KEYS` เติม `'/templates': 'templates',` ต่อจาก `'/setup': 'setup',` และใน `TITLES` เติมต่อจาก `setup`:

```ts
  templates: ['Template ข้อความ', 'ข้อความสำเร็จรูปที่ใช้ส่งผ่าน JST · เซลล์เห็นเฉพาะ template ที่เปิดใช้'],
```

- [ ] **Step 4: แก้ `lib/nav.ts`** — แทนบรรทัดกลุ่ม Tool ด้วย

```ts
  {
    label: 'Tool', id: 'nav-tool', adminOnly: true,
    items: [
      { key: 'setup', href: '/setup', label: 'ตั้งค่า', icon: PATHS.gear, id: 'nav-setup' },
      { key: 'templates', href: '/templates', label: 'Template ข้อความ', icon: PATHS.chat, id: 'nav-templates' },
    ],
  },
```

- [ ] **Step 5: สร้าง `app/(app)/templates/page.tsx`** (ตัว `TemplatesPage` สร้างใน Task 7 — ไฟล์นี้ commit พร้อม Task 7)

```tsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { TemplatesPage } from '@/components/templates/TemplatesPage';
import { useApp } from '@/lib/state/AppProvider';

/** /templates — หัวหน้าเท่านั้น (เหมือน /setup: ไม่ใช่หัวหน้า → /leads) */
export default function Page() {
  const { state } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!state.isAdmin) router.replace('/leads');
  }, [state.isAdmin, router]);
  if (!state.isAdmin) return null;
  return <TemplatesPage />;
}
```

- [ ] **Step 6: รัน test** — `npx vitest run lib/routes.test.ts` → PASS

- [ ] **Step 7: Commit** (ยังไม่รวม page.tsx)

```bash
git add lib/routes.ts lib/routes.test.ts lib/nav.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): templates route and Tool menu item" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: หน้า `/templates` (รายการ + แผงแก้ไข)

**Files:**
- Create: `components/templates/TemplatesPage.tsx`, `components/templates/TemplateList.tsx`, `components/templates/TemplateEditor.tsx`
- Add: `app/(app)/templates/page.tsx` (จาก Task 6)
- Modify: `styles/app.css` (ต่อท้ายส่วนหน้าตั้งค่า — ก่อน `@media (max-width: 760px)` ตัวแรกที่บรรทัด ~492 สำหรับกฎเดสก์ท็อป และกฎมือถือใส่ใน media block ของตัวเอง)

พฤติกรรม (spec ข้อ 4):
- เดสก์ท็อป: ซ้าย = รายการ, ขวา = แผงแก้ไข (ไม่ได้เลือก = สร้างใหม่) · มือถือ ≤ 760px: แผงแก้ไขซ่อน จนแตะการ์ด / "+ สร้าง template" → เปิดเป็น bottom sheet (`.tpl-page.editing`)
- แก้ค้างแล้วกดการ์ดอื่น / สร้างใหม่ → แถบ `#tpl-dirty` "มีการแก้ไขที่ยังไม่บันทึก" ปุ่ม `#tpl-discard` ทิ้งการแก้ไข / `#tpl-keep` กลับไปแก้
- แบรนด์ของรายการเริ่มตามแบรนด์ใหญ่ใน topbar (ทั้งหมด = ทั้งหมด) และตามเมื่อแบรนด์ใหญ่เปลี่ยน

- [ ] **Step 1: สร้าง `components/templates/TemplateList.tsx`**

```tsx
'use client';

import type { Template, TemplateUsage } from '@/lib/api/types';
import { BRAND, PATHS } from '@/lib/constants';
import {
  AUDIENCE_LABEL, AUDIENCES, audienceOf, emptyText, usageFor, type AudienceFilter, type StatusFilter, type TemplateFilter,
} from '@/lib/domain/templates';

interface Props {
  /** null = กำลังโหลด */
  all: ReadonlyArray<Template> | null;
  list: ReadonlyArray<Template>;
  filter: TemplateFilter;
  onFilter: (f: TemplateFilter) => void;
  usage: ReadonlyArray<TemplateUsage>;
  selected: string | null;
  onOpen: (id: string) => void;
}

/** รายการ template (ซ้าย): ค้น + ชิปกลุ่ม + สถานะ · การ์ดละ 1 template (spec 2026-12-14 ข้อ 4) */
export function TemplateList({ all, list, filter, onFilter, usage, selected, onOpen }: Props) {
  const set = (p: Partial<TemplateFilter>) => onFilter({ ...filter, ...p });
  return (
    <div className="panel tpl-list" id="tpl-list">
      <div className="panel-b tpl-filters">
        <label className="search" htmlFor="tpl-q">
          <svg viewBox="0 0 24 24"><path d={PATHS.search} /></svg>
          <input id="tpl-q" type="search" placeholder="ค้นชื่อหรือข้อความ" value={filter.q} onChange={(e) => set({ q: e.target.value })} />
        </label>
        <div className="tpl-filter-row">
          <div className="chip-row" id="tpl-aud-filter" role="group" aria-label="ใช้กับ">
            {(['all', ...AUDIENCES] as AudienceFilter[]).map((a) => (
              <button key={a} type="button" className={`chip${filter.audience === a ? ' active' : ''}`} data-aud-filter={a} aria-pressed={filter.audience === a} onClick={() => set({ audience: a })}>
                {a === 'all' ? 'ทั้งหมด' : AUDIENCE_LABEL[a]}
              </button>
            ))}
          </div>
          <select className="select" id="tpl-status" aria-label="สถานะ" value={filter.status} onChange={(e) => set({ status: e.target.value as StatusFilter })}>
            <option value="all">เปิด + ปิดใช้</option>
            <option value="active">เปิดใช้</option>
            <option value="inactive">ปิดใช้</option>
          </select>
        </div>
      </div>
      <div className="tpl-cards">
        {all === null ? (
          <p className="help">กำลังโหลด template…</p>
        ) : list.length ? (
          list.map((t) => {
            const u = usageFor(usage, t.id);
            return (
              <button key={t.id} type="button" className={`tpl-card${selected === t.id ? ' on' : ''}`} data-tpl={t.id} aria-pressed={selected === t.id} onClick={() => onOpen(t.id)}>
                <span className="tpl-card-h">
                  <b>{t.name}</b>
                  {t.active ? <span className="badge s-won plain">เปิดใช้</span> : <span className="badge s-new plain">ปิดใช้</span>}
                </span>
                <span className="tpl-card-tags">
                  <span className={`tag ${t.brand === 'bebeplay' ? 'bebe' : 'host'}`}>{BRAND[t.brand]}</span>
                  {audienceOf(t).map((a) => <span key={a} className="tag" data-aud={a}>{AUDIENCE_LABEL[a]}</span>)}
                </span>
                <span className="tpl-card-body">{t.body}</span>
                <span className="sub">{u ? `ใช้ส่งแล้ว ${u.batches.toLocaleString('th-TH')} ชุด` : 'ยังไม่เคยใช้ส่ง'}</span>
              </button>
            );
          })
        ) : (
          <div className="empty" style={{ padding: 24 }}>{emptyText(all, filter)}</div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: สร้าง `components/templates/TemplateEditor.tsx`**

```tsx
'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { TemplateAudience, TemplateUsage } from '@/lib/api/types';
import { BRAND, type Brand } from '@/lib/constants';
import { renderTemplate, stamp, TEMPLATE_VARS } from '@/lib/domain/outreach';
import {
  AUDIENCE_LABEL, AUDIENCES, BODY_MAX, NAME_MAX, insertVar, previewValues, rfmDefaults, toggleAudience, usageFor, type TplForm,
} from '@/lib/domain/templates';
import { useAppState } from '@/lib/state/AppProvider';

interface Props {
  form: TplForm;
  onChange: (f: TplForm) => void;
  usage: ReadonlyArray<TemplateUsage>;
  /** กดการ์ดอื่น/สร้างใหม่ระหว่างแก้ค้าง → แสดงแถบเตือน */
  pending: boolean;
  onDiscard: () => void;
  onKeep: () => void;
  err: string;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

/** แผงแก้ไข template (ขวา / bottom sheet บนมือถือ) — spec 2026-12-14 ข้อ 4 */
export function TemplateEditor({ form, onChange, usage, pending, onDiscard, onKeep, err, saving, onSave, onCancel }: Props) {
  const { rfmConfig } = useAppState();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<TemplateAudience>('customer');
  const shown: TemplateAudience = form.audience.includes(view) ? view : form.audience[0] ?? 'customer';
  const preview = renderTemplate(form.body, previewValues(shown));
  const set = (patch: Partial<TplForm>) => onChange({ ...form, ...patch });
  const u = form.id ? usageFor(usage, form.id) : null;
  const rfm = form.id ? rfmDefaults(rfmConfig, form.id) : [];

  function insert(token: string) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? form.body.length;
    const end = el?.selectionEnd ?? start;
    const r = insertVar(form.body, start, end, token);
    set({ body: r.text });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(r.caret, r.caret);
    });
  }

  return (
    <form className="panel tpl-editor" id="tpl-form" noValidate onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <div className="panel-h">
        <h2>{form.id ? 'แก้ไข template' : 'สร้าง template ใหม่'}</h2>
        {form.id && form.updatedAt ? <span className="sub">แก้ล่าสุด {stamp(form.updatedAt)}</span> : null}
        <button type="button" className="icon-btn tpl-close" aria-label="ปิด" onClick={onCancel}>✕</button>
      </div>
      <div className="panel-b tpl-fields">
        {pending ? (
          <div className="warn tpl-dirty" id="tpl-dirty" role="alert">
            <span>มีการแก้ไขที่ยังไม่บันทึก</span>
            <span className="toolbar">
              <button type="button" className="btn sm danger" id="tpl-discard" onClick={onDiscard}>ทิ้งการแก้ไข</button>
              <button type="button" className="btn sm" id="tpl-keep" onClick={onKeep}>กลับไปแก้</button>
            </span>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="tpl-name">ชื่อ template</label>
          <input className="input" id="tpl-name" maxLength={NAME_MAX} placeholder="เช่น ทักลูกค้าเก่า 6 เดือน" value={form.name} disabled={saving} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="form-grid">
          <div className="field">
            <span className="field-lbl">แบรนด์</span>
            <div className="seg" role="group" aria-label="แบรนด์ของ template">
              {(Object.keys(BRAND) as Brand[]).map((b) => (
                <button key={b} type="button" data-tpl-brand={b} className={form.brand === b ? 'active' : ''} aria-pressed={form.brand === b} disabled={saving} onClick={() => set({ brand: b })}>
                  {BRAND[b]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-lbl">ใช้กับ</span>
            <div className="tpl-aud" role="group" aria-label="ใช้กับ">
              {AUDIENCES.map((a) => (
                <label key={a}>
                  <input type="checkbox" data-tpl-aud={a} checked={form.audience.includes(a)} disabled={saving} onChange={() => set({ audience: toggleAudience(form.audience, a) })} />
                  {AUDIENCE_LABEL[a]}
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="field">
          <div className="tpl-body-h">
            <label htmlFor="tpl-body">ข้อความ</label>
            <span className={`sub num${form.body.trim().length > BODY_MAX ? ' bad' : ''}`} id="tpl-count">
              {form.body.length.toLocaleString('th-TH')} / {BODY_MAX.toLocaleString('th-TH')}
            </span>
          </div>
          <div className="tpl-vars" role="group" aria-label="แทรกตัวแปร">
            {TEMPLATE_VARS.map((v) => (
              <button key={v.key} type="button" className="chip" data-tpl-var={v.key} title={v.label} disabled={saving} onClick={() => insert(v.key)}>
                {v.key}{v.key === '{โฆษณา}' ? <span className="count">ลูกค้าใหม่เท่านั้น</span> : null}
              </button>
            ))}
          </div>
          <textarea ref={bodyRef} className="textarea" id="tpl-body" rows={6} placeholder="พิมพ์ข้อความ กดปุ่มด้านบนเพื่อแทรกตัวแปร" value={form.body} disabled={saving} onChange={(e) => set({ body: e.target.value })} />
        </div>
        {form.body.trim() ? (
          <div className="chk" id="tpl-preview">
            <div className="chk-h">
              <b>ตัวอย่าง</b>
              {form.audience.length > 1 ? (
                <div className="seg" role="group" aria-label="ตัวอย่างของ">
                  {form.audience.map((a) => (
                    <button key={a} type="button" data-tpl-view={a} className={shown === a ? 'active' : ''} aria-pressed={shown === a} onClick={() => setView(a)}>{AUDIENCE_LABEL[a]}</button>
                  ))}
                </div>
              ) : (
                <span className="sub">{AUDIENCE_LABEL[shown]}</span>
              )}
            </div>
            <div className="tpl-bubble">{preview.text}</div>
            {preview.unknown.length ? <div className="sub bad">ไม่รู้จักตัวแปร {preview.unknown.join(' ')} — จะส่งตามที่พิมพ์</div> : null}
          </div>
        ) : null}
        {form.id ? (
          <div className="tpl-usage" id="tpl-usage">
            <b>ถูกใช้ที่ไหนบ้าง</b>
            <div className="sub">{u ? `ส่งเป็นชุดแล้ว ${u.batches.toLocaleString('th-TH')} ชุด · ล่าสุด ${stamp(u.lastUsedAt)}` : 'ยังไม่เคยใช้ส่ง'}</div>
            <div className="sub">
              {rfm.length ? `ค่าเริ่มต้นของกลุ่ม RFM: ${rfm.map((r) => `${r.segment} (${BRAND[r.brand]})`).join(', ')}` : 'ยังไม่ได้เป็นค่าเริ่มต้นของกลุ่ม RFM ใด'}
              {' · '}<Link href="/rfm">ดูกลุ่ม RFM</Link>
            </div>
          </div>
        ) : null}
        {err ? <div className="login-err">{err}</div> : null}
      </div>
      <div className="tpl-foot">
        <label className="switch">
          <input type="checkbox" id="tpl-active" checked={form.active} disabled={saving} onChange={(e) => set({ active: e.target.checked })} />
          <span />
          เปิดใช้งาน
        </label>
        <span className="tpl-foot-btns">
          <button type="button" className="btn" id="tpl-cancel" disabled={saving} onClick={onCancel}>ยกเลิก</button>
          <button className="btn primary" id="tpl-save" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึก template'}</button>
        </span>
      </div>
    </form>
  );
}
```

- [ ] **Step 3: สร้าง `components/templates/TemplatesPage.tsx`**

```tsx
'use client';

import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { getTemplateUsage, getTemplates, saveTemplate } from '@/lib/api/rpc';
import type { Template, TemplateUsage } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE } from '@/lib/constants';
import { pageBrand } from '@/lib/domain/brand';
import { upsertTemplate } from '@/lib/domain/outreach';
import {
  brandCounts, defaultFilter, emptyForm, filterTemplates, formDirty, formOf, validateTemplateForm, type BrandScope, type TemplateFilter, type TplForm,
} from '@/lib/domain/templates';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { TemplateEditor } from './TemplateEditor';
import { TemplateList } from './TemplateList';

type Pending = { kind: 'open'; id: string } | { kind: 'new' };
const SCOPES: ReadonlyArray<BrandScope> = ['all', 'bebeplay', 'hosttail'];

/**
 * หน้า Template ข้อความ (spec 2026-12-14 ข้อ 4) — หัวหน้าเท่านั้น
 * โหลด dsales_templates_list(null) (หัวหน้าเห็นที่ปิดใช้ด้วย) + dsales_template_usage ครั้งเดียวตอนเข้า · บันทึกแล้วแทนแถวเดิมในรายการ
 */
export function TemplatesPage() {
  const { live, outreachDemo, brand: scope } = useAppState();
  const { toast, toastError, once, handleAuthError } = useActions();
  const [liveList, setLiveList] = useState<Template[] | null>(null);
  const [liveUsage, setLiveUsage] = useState<TemplateUsage[]>([]);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<TemplateFilter>(() => defaultFilter(pageBrand(scope) || 'all'));
  // แบรนด์ใหญ่ใน topbar เปลี่ยน → รายการตามไปด้วย (ปรับระหว่าง render เหมือนการ์ดเดิม)
  const [followed, setFollowed] = useState(scope);
  if (followed !== scope) {
    setFollowed(scope);
    setFilter((f) => ({ ...f, brand: pageBrand(scope) || 'all' }));
  }
  const [base, setBase] = useState<TplForm>(() => emptyForm(pageBrand(scope) || 'bebeplay'));
  const [form, setForm] = useState<TplForm>(base);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getTemplates(null).then(
      (l) => {
        if (alive) setLiveList(l || []);
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('โหลด template ไม่สำเร็จ: ' + errorMessage(e));
        setLiveList([]);
      },
    );
    // จำนวนชุดที่ใช้ส่ง: โหลดไม่ได้ = ไม่แสดงตัวเลข (หน้ายังใช้งานได้)
    getTemplateUsage().then(
      (u) => {
        if (alive) setLiveUsage(u || []);
      },
      (e: unknown) => {
        if (alive) handleAuthError(e);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  const all = live ? liveList : outreachDemo?.templates ?? [];
  const usage = live ? liveUsage : outreachDemo?.usage ?? [];
  const list = useMemo(() => filterTemplates(all ?? [], filter), [all, filter]);
  const counts = useMemo(() => brandCounts(all ?? []), [all]);

  function apply(p: Pending) {
    const t = p.kind === 'open' ? (all ?? []).find((x) => x.id === p.id) : undefined;
    const next = t ? formOf(t) : emptyForm(filter.brand === 'all' ? form.brand : filter.brand);
    setBase(next);
    setForm(next);
    setFormErr('');
    setPending(null);
    setOpen(true);
  }
  function request(p: Pending) {
    if (formDirty(form, base)) {
      setPending(p);
      setOpen(true);
      return;
    }
    apply(p);
  }
  function onCancel() {
    setForm(base);
    setFormErr('');
    setPending(null);
    setOpen(false);
  }

  async function onSave() {
    const v = validateTemplateForm(form);
    setFormErr(v ?? '');
    if (v) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('template-save', async () => {
      setSaving(true);
      try {
        const t = await saveTemplate(form);
        setLiveList((l) => upsertTemplate(l ?? [], t));
        const next = formOf(t);
        setBase(next);
        setForm(next);
        setPending(null);
        toast(form.id ? 'บันทึก template แล้ว' : 'สร้าง template แล้ว');
      } catch (e) {
        toastError(e);
      } finally {
        setSaving(false);
      }
    });
  }

  return (
    <div className={`tpl-page${open ? ' editing' : ''}`} id="tpl-page">
      <div className="tpl-head">
        <div className="seg" id="tpl-scope" role="group" aria-label="แบรนด์">
          {SCOPES.map((b) => (
            <button key={b} type="button" data-tpl-scope={b} className={filter.brand === b ? 'active' : ''} aria-pressed={filter.brand === b} onClick={() => setFilter((f) => ({ ...f, brand: b }))}>
              {b === 'all' ? 'ทั้งหมด' : BRAND[b]} <span className="count">{counts[b]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn primary" id="tpl-new" onClick={() => request({ kind: 'new' })}>+ สร้าง template</button>
      </div>
      {err ? <div className="login-err">{err}</div> : null}
      <div className="tpl-grid">
        <TemplateList all={all} list={list} filter={filter} onFilter={setFilter} usage={usage} selected={form.id} onOpen={(id) => request({ kind: 'open', id })} />
        <div className="tpl-sheet-bg" aria-hidden="true" onClick={onCancel} />
        <TemplateEditor
          form={form} onChange={setForm} usage={usage} pending={!!pending}
          onDiscard={() => { if (pending) apply(pending); }} onKeep={() => setPending(null)}
          err={formErr} saving={saving} onSave={() => void onSave()} onCancel={onCancel}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: CSS** — เติมใน `styles/app.css` ต่อจากกฎ `.help` (บรรทัด ~290, ก่อน `.modal-root`)

```css
/* ---------- หน้า Template ข้อความ (/templates) ---------- */
.tpl-page { display: flex; flex-direction: column; gap: 16px; }
.tpl-head { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
.tpl-head .seg .count { opacity: .7; font-size: 12px; margin-left: 2px; }
.tpl-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 16px; align-items: start; }
.tpl-filters { display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--divider); }
.tpl-filters .search { flex: none; min-width: 0; }
.tpl-filter-row { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.tpl-cards { display: flex; flex-direction: column; gap: 8px; padding: 12px; }
.tpl-card {
  display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 12px; text-align: left; font: inherit; color: var(--fg);
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); cursor: pointer;
}
.tpl-card:hover { border-color: var(--border-strong); }
.tpl-card.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.tpl-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tpl-card-h { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.tpl-card-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.tpl-card-body { color: var(--fg-2); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tpl-editor { position: sticky; top: 16px; }
.tpl-editor .panel-h .sub { margin-left: auto; }
.tpl-close { display: none; }
.tpl-fields { display: flex; flex-direction: column; gap: 14px; }
.field-lbl { font-size: 13px; color: var(--fg); font-weight: 600; }
.tpl-aud { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; min-height: 36px; }
.tpl-aud label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
.tpl-body-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.tpl-vars { display: flex; gap: 6px; flex-wrap: wrap; }
.tpl-vars .chip .count { margin-left: 4px; }
.tpl-bubble { white-space: pre-wrap; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 10px 12px; }
.tpl-editor .bad { color: var(--bad); }
.tpl-dirty { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.tpl-usage { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: var(--radius); background: var(--fill-2); }
.tpl-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-top: 1px solid var(--divider); }
.tpl-foot-btns { display: flex; gap: 8px; }
.tpl-sheet-bg { display: none; }
```

และเติมกฎมือถือในบล็อก `@media (max-width: 760px)` บล็อกสุดท้ายของไฟล์ (ที่มี `.modal-root { place-items: end center; … }` บรรทัด ~673):

```css
  /* /templates: แผงแก้ไขเป็น bottom sheet (เปิดเมื่อแตะการ์ด / สร้าง) */
  .tpl-grid { grid-template-columns: 1fr; }
  .tpl-head .seg, .tpl-head #tpl-new { width: 100%; }
  .tpl-page:not(.editing) .tpl-editor { display: none; }
  .tpl-page.editing .tpl-sheet-bg { display: block; position: fixed; inset: 0; z-index: 50; background: var(--scrim); }
  .tpl-page.editing .tpl-editor {
    position: fixed; left: 0; right: 0; bottom: 0; top: auto; z-index: 51; max-height: 92vh; max-height: 92dvh; overflow: auto;
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .tpl-close { display: inline-grid; }
  .tpl-editor .form-grid { grid-template-columns: 1fr; }
```

- [ ] **Step 5: ตรวจ**

Run: `npm run typecheck` และ `npm run lint` → ผ่าน
Run (background): `NEXT_PUBLIC_FIXTURES=1 npx next dev -p 3100` แล้วเปิด `http://127.0.0.1:3100/templates` ด้วย browser pane (desktop 1440 + mobile 390): เห็นการ์ด 4 ใบ (ทั้งหมด 4 / Bebeplay 3 / Hosttail 1), กดการ์ด → แผงขวาเป็น "แก้ไข template", มือถือแผงเปิดเป็น sheet และปิดด้วย ✕ / ยกเลิก · หยุด dev server (ตาม process id ที่เริ่มเอง) ก่อนไป Task ถัดไป

- [ ] **Step 6: Commit**

```bash
git add components/templates "app/(app)/templates/page.tsx" styles/app.css
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): message templates page" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: popup ส่งข้อความกรอง audience

**Files:**
- Modify: `components/modals/SendOutreachModal.tsx` (~บรรทัด 66 และ 79-82)
- Modify: `components/newLeads/NewLeadSendModal.tsx` (~บรรทัด 70 และ 85-88)

- [ ] **Step 1: SendOutreachModal** (Direct Sale / ลูกค้าเก่า) — เปลี่ยน 3 จุด:

```tsx
    getTemplates(brand, 'customer').then(
```

```tsx
  // template ที่เปิดใช้ของแบรนด์ที่เลือก และใช้กับลูกค้าเก่า (audience — กรองฝั่งเว็บ)
  const templates = useMemo(() => {
    if (!live) return activeTemplates(outreachDemo?.templates ?? [], brand, 'customer');
    return liveTemplates?.brand === brand ? activeTemplates(liveTemplates.list, brand, 'customer') : null;
  }, [live, outreachDemo, liveTemplates, brand]);
```

(คอมเมนต์ `// template ที่เปิดใช้ของแบรนด์ที่เลือก` เหนือ useEffect เดิมคงไว้ได้)

- [ ] **Step 2: NewLeadSendModal** (แท็บลูกค้าใหม่):

```tsx
    getTemplates(brand, 'new_lead').then(
```

```tsx
  const templates = useMemo(() => {
    if (!live) return activeTemplates(outreachDemo?.templates ?? [], brand, 'new_lead');
    return liveTemplates?.brand === brand ? activeTemplates(liveTemplates.list, brand, 'new_lead') : null;
  }, [live, outreachDemo, liveTemplates, brand]);
```

- [ ] **Step 3: e2e ของ popup** — `e2e/new-leads.spec.ts` ในเทสต์ `'new-lead follow: send one room with a template'` ก่อนบรรทัด `selectOption('tpl-bebe-1')` เติม:

```ts
  // audience: template ลูกค้าเก่าอย่างเดียว (tpl-bebe-2 ปิดใช้, tpl-host-1 คนละแบรนด์) ไม่อยู่ · tpl-bebe-3 = ลูกค้าใหม่อย่างเดียว
  await expect(page.locator('#nl-send-template option')).toHaveText(['พิมพ์ข้อความเอง', 'ทักลูกค้าเก่า 6 เดือน', 'ทักลูกค้าจากโฆษณา']);
```

`e2e/outreach.spec.ts` บรรทัด 93 (`toHaveText(['ทักลูกค้าเก่า 6 เดือน'])`) เติมคอมเมนต์เหนือบรรทัด:

```ts
      // tpl-bebe-3 (ใช้กับลูกค้าใหม่อย่างเดียว) ไม่อยู่ใน popup Direct Sale
```

- [ ] **Step 4: รัน**

Run: `npm run typecheck` → ผ่าน
Run: `npx playwright test e2e/new-leads.spec.ts -g "send one room with a template"` และ `npx playwright test e2e/outreach.spec.ts -g "send"` → PASS (Playwright เปิด dev server เอง — ต้องไม่มี dev server ของ Task 7 ค้างที่พอร์ต 3100)

- [ ] **Step 5: Commit**

```bash
git add components/modals/SendOutreachModal.tsx components/newLeads/NewLeadSendModal.tsx e2e/new-leads.spec.ts e2e/outreach.spec.ts
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): send popups show templates for their audience" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 9: แท็บ Worker (`components/setup/WorkerPanel.tsx`)

**Files:**
- Move: `components/setup/OutreachPanels.tsx` → `components/setup/WorkerPanel.tsx` (`git mv`) แล้วเขียนทั้งไฟล์ใหม่ตามด้านล่าง (ลบ `TemplatePanel` ออก — ย้ายไปหน้า `/templates` แล้ว)
- Modify: `components/setup/SetupPage.tsx` บรรทัด import (`./OutreachPanels` → `./WorkerPanel`, เอา `TemplatePanel` ออกจาก import และ JSX — Task 11 เขียนไฟล์นี้ใหม่ทั้งไฟล์)
- Modify: `styles/app.css`

ข้อมูล/RPC เดิมทั้งหมด (`getWorkerStatus`, `setWorkerSettings`, `setWorkerPrimary`, `resetWorkerState`, `findWorkerRooms`) — เปลี่ยนเฉพาะการจัดหน้า (spec ข้อ 6, artboard SetupWorker) · id เดิมคงไว้: `#wk-panel` `#wk-form` `#wk-interval` `#wk-cap` `#wk-test` `#wk-rooms` `#wk-room-search` `#wk-room-q` `#wk-room-results` `#wk-save` `[data-worker]` `[data-act]` `[data-role]` · ใหม่: `#wk-banner` `#wk-stats` `#wk-settings` `#wk-test-box` `#wk-dirty`

- [ ] **Step 1: ย้ายไฟล์** — `git mv components/setup/OutreachPanels.tsx components/setup/WorkerPanel.tsx`

- [ ] **Step 2: เขียน `components/setup/WorkerPanel.tsx` ทั้งไฟล์**

```tsx
'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { findWorkerRooms, getWorkerStatus, resetWorkerState, setWorkerPrimary, setWorkerSettings } from '@/lib/api/rpc';
import type { WorkerRoom, WorkerStatus } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import {
  canBePrimary, CLOUD_WORKER_ID, isWorkerOnline, lineCapText, roomLabel, stamp, standbyActive, testModeBanner, toggleRoom, validateSettings,
  workerBadge, workerForm, workerFormChanges, workerRole, type WorkerForm,
} from '@/lib/domain/outreach';
import { useActions, useAppState } from '@/lib/state/AppProvider';

const n = (v: number | string | null | undefined) => Number(v || 0).toLocaleString('th-TH');

/**
 * แท็บ Worker ส่งข้อความ (spec 2026-12-14 ข้อ 6): แถบโหมดทดสอบ → ตัวเลข 4 ช่อง → เครื่องที่ส่งข้อความ → ตั้งค่าการส่ง
 * สถานะ worker (ออนไลน์ = heartbeat < 3 นาที, state, session JST, ส่งชั่วโมงนี้, คิวรอ, error ล่าสุด)
 * และตั้งค่า (dsales_worker_settings_set): ระยะห่าง, เพดาน LINE ต่อเดือน, โหมดทดสอบ + ห้องทดสอบ (ค้นด้วย dsales_worker_find_rooms)
 */
export function WorkerPanel() {
  const { live, outreachDemo } = useAppState();
  const { toast, toastError, once, handleAuthError } = useActions();
  const [liveStatus, setLiveStatus] = useState<WorkerStatus | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<WorkerForm | null>(() => (!live && outreachDemo ? workerForm(outreachDemo.worker) : null));
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [rooms, setRooms] = useState<WorkerRoom[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyWorker, setBusyWorker] = useState('');
  const [busyKind, setBusyKind] = useState<'primary' | 'reset' | ''>('');
  /** worker ที่กดตั้งตัวหลักครั้งแรกแล้ว (รอกดยืนยัน) */
  const [armed, setArmed] = useState('');
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** worker_id → heartbeat_at ตอนกดเริ่มใหม่ · ล้างเมื่อ heartbeat เปลี่ยน */
  const [resetAt, setResetAt] = useState<ReadonlyMap<string, string | null>>(new Map());
  useEffect(() => () => {
    if (armTimer.current) clearTimeout(armTimer.current);
  }, []);
  // ป้ายของห้องที่เคยเห็นจากผลค้นหา (dsales_worker_status_get คืนแค่ ms_id ของห้องทดสอบ)
  const [known, setKnown] = useState<ReadonlyMap<number, WorkerRoom>>(() => new Map((outreachDemo?.rooms ?? []).map((r) => [r.ms_id, r])));

  useEffect(() => {
    if (!live) return;
    let alive = true;
    getWorkerStatus().then(
      (s) => {
        if (!alive) return;
        setLiveStatus(s);
        setForm(workerForm(s));
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setErr('โหลดสถานะ worker ไม่สำเร็จ: ' + errorMessage(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  const status = live ? liveStatus : outreachDemo?.worker ?? null;
  const covering = status ? standbyActive(status) : false;
  // หลังกด "เริ่มใหม่" แถวจะรอ heartbeat ใหม่ — โหลดสถานะซ้ำครั้งเดียวหลัง 70 วินาที (รอบ cron 1 นาที) ไม่ poll ตลอด
  const anyWaiting = live && !!liveStatus?.workers.some((w) => resetAt.has(w.worker_id) && resetAt.get(w.worker_id) === w.heartbeat_at);
  useEffect(() => {
    if (!anyWaiting) return;
    const t = setTimeout(() => {
      getWorkerStatus().then(setLiveStatus, () => {});
    }, 70_000);
    return () => clearTimeout(t);
  }, [anyWaiting]);

  async function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = q.trim();
    if (text.length < 2) {
      setRooms([]);
      return;
    }
    if (!live) {
      setRooms((outreachDemo?.rooms ?? []).filter((r) => (r.customer || '').toLowerCase().includes(text.toLowerCase())));
      return;
    }
    setSearching(true);
    try {
      const r = (await findWorkerRooms(text)) || [];
      setRooms(r);
      setKnown((m) => new Map([...m, ...r.map((x) => [x.ms_id, x] as const)]));
    } catch (e2) {
      toastError(e2);
    } finally {
      setSearching(false);
    }
  }

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const v = validateSettings(form);
    setFormErr(v ?? '');
    if (v) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('worker-settings', async () => {
      setSaving(true);
      try {
        const s = await setWorkerSettings({ interval: Number(form.interval), lineCap: Number(form.lineCap), testMode: form.testMode, testMsIds: form.testMsIds });
        setLiveStatus(s);
        setForm(workerForm(s));
        toast('บันทึกการตั้งค่า worker แล้ว');
      } catch (e2) {
        toastError(e2);
      } finally {
        setSaving(false);
      }
    });
  }

  function disarm() {
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = null;
    setArmed('');
  }

  /** ปุ่มของ worker แต่ละตัว: ตั้งตัวหลัก (กด 2 ครั้ง) / เริ่มใหม่ — ทั้งคู่คืนสถานะล่าสุด */
  async function workerAction(w: WorkerStatus['workers'][number], kind: 'primary' | 'reset') {
    const id = w.worker_id;
    if (kind === 'primary' && armed !== id) {
      disarm();
      setArmed(id);
      armTimer.current = setTimeout(() => setArmed(''), 5000);
      return;
    }
    disarm();
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once(`worker-act-${id}`, async () => {
      setBusyWorker(id);
      setBusyKind(kind);
      try {
        setLiveStatus(await (kind === 'primary' ? setWorkerPrimary(id) : resetWorkerState(id)));
        if (kind === 'reset') setResetAt((m) => new Map([...m, [id, w.heartbeat_at]]));
        toast(kind === 'primary' ? `ตั้ง ${id} เป็นตัวหลักแล้ว` : `เริ่ม ${id} ใหม่แล้ว — รอบถัดไปจะทำงานต่อ`);
      } catch (e2) {
        toastError(e2);
      } finally {
        setBusyWorker('');
        setBusyKind('');
      }
    });
  }

  const label = (id: number) => {
    const r = known.get(id);
    return r ? roomLabel(r) : `ห้อง ${id}`;
  };
  const banner = status ? testModeBanner(status, label) : null;
  const saved = status ? workerForm(status) : null;
  const changes = form && saved ? workerFormChanges(form, saved) : 0;

  return (
    <div className="wk" id="wk-panel">
      {err ? <div className="login-err">{err}</div> : null}
      {banner ? (
        <div className="warn wk-banner" id="wk-banner">
          {banner} <a href="#wk-test-box">ไปที่โหมดทดสอบ</a>
        </div>
      ) : null}
      {!status ? (
        <p className="help">{err ? '' : 'กำลังโหลดสถานะ worker…'}</p>
      ) : (
        <>
          <div className="wk-stats" id="wk-stats">
            <div className="wk-stat"><span className="sub">คิวรอ</span><b className="num">{n(status.queue.queued)}</b></div>
            <div className="wk-stat"><span className="sub">กำลังส่ง</span><b className="num">{n(status.queue.sending)}</b></div>
            <div className="wk-stat"><span className="sub">ส่งชั่วโมงนี้</span><b className="num">{n(status.queue.sent_last_hour)}</b></div>
            <div className="wk-stat"><span className="sub">LINE เดือนนี้</span><b className="num">{lineCapText(status.queue.line_sent_this_month, status.settings.line_monthly_cap)}</b></div>
          </div>
          <div className="panel">
            <div className="panel-h"><h2>เครื่องที่ส่งข้อความ</h2></div>
            <div className="panel-b">
              {status.workers.length ? (
                <div className="wk-workers">
                  {status.workers.map((w) => {
                    const on = isWorkerOnline(w);
                    const badge = workerBadge(w);
                    const role = workerRole(w, status.primary);
                    const waiting = resetAt.has(w.worker_id) && resetAt.get(w.worker_id) === w.heartbeat_at;
                    const canReset = w.worker_id === CLOUD_WORKER_ID && w.state === 'stopped' && !waiting;
                    const isArmed = armed === w.worker_id;
                    const canPrimary = canBePrimary(w, status.primary);
                    return (
                      <div key={w.worker_id} className={`wk-card${role === 'ตัวหลัก' ? ' primary' : ''}`} data-worker={w.worker_id}>
                        <div className="wk-card-h">
                          <span className={`wk-dot${on ? ' on' : ''}`} aria-hidden="true" />
                          <b>{w.worker_id}</b>
                          {role ? <span className="tag" data-role>{role}</span> : null}
                          <span className={`badge plain ${badge.cls}`}>{badge.text}</span>
                        </div>
                        <dl className="wk-facts">
                          <div><dt>ล่าสุด</dt><dd>{on ? 'ออนไลน์' : 'ออฟไลน์'} · {stamp(w.heartbeat_at)}</dd></div>
                          <div><dt>JST</dt><dd>{w.jst_session_ok ? 'เชื่อมต่อแล้ว' : 'ยังไม่ได้ล็อกอิน'}</dd></div>
                          <div><dt>ส่งชั่วโมงนี้</dt><dd className="num">{n(w.sent_last_hour)}</dd></div>
                          <div><dt>คิวรอ</dt><dd className="num">{n(w.queue_waiting)}</dd></div>
                        </dl>
                        {badge.hint ? <div className="sub bad">{badge.hint}</div> : null}
                        {w.last_error ? (
                          <details className="wk-err" open={!on}>
                            <summary>มี error ล่าสุด</summary>
                            <div className="sub bad">{w.last_error}</div>
                          </details>
                        ) : null}
                        {role === 'ตัวสำรอง' && covering ? <div className="sub">กำลังรับงานแทนตัวหลัก</div> : null}
                        {waiting ? <div className="sub">รอรอบถัดไป…</div> : null}
                        {role !== 'ตัวหลัก' && !on ? <div className="sub">ออฟไลน์ ตั้งเป็นตัวหลักไม่ได้</div> : null}
                        {canPrimary || canReset ? (
                          <div className="toolbar">
                            {canPrimary ? (
                              <button type="button" className="btn sm" data-act="primary" disabled={!!busyWorker}
                                aria-label={`ตั้ง ${w.worker_id} เป็นตัวหลัก`}
                                onClick={() => void workerAction(w, 'primary')}>
                                {busyWorker === w.worker_id && busyKind === 'primary' ? 'กำลังตั้ง…' : isArmed ? `ยืนยัน: ให้ ${w.worker_id} ส่งข้อความแทนตัวอื่น` : 'ตั้งเป็นตัวหลัก'}
                              </button>
                            ) : null}
                            {canReset ? (
                              <button type="button" className="btn sm" data-act="reset" disabled={!!busyWorker}
                                aria-label={`เริ่ม ${w.worker_id} ใหม่`}
                                onClick={() => void workerAction(w, 'reset')}>
                                {busyWorker === w.worker_id && busyKind === 'reset' ? 'กำลังเริ่มใหม่…' : 'เริ่มใหม่'}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty" style={{ padding: 24 }}>ยังไม่มี worker ส่ง heartbeat เข้ามา</div>
              )}
            </div>
          </div>
        </>
      )}
      {form ? (
        <div className="panel" id="wk-settings">
          <div className="panel-h"><h2>ตั้งค่าการส่ง</h2></div>
          <div className="panel-b wk-set">
            <form id="wk-form" className="form-grid" noValidate onSubmit={(e) => void onSave(e)}>
              <div className="field">
                <label htmlFor="wk-interval">ระยะห่างระหว่างข้อความ (วินาที)</label>
                <input className="input" id="wk-interval" type="number" min={5} max={3600} step={1} value={form.interval} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, interval: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="wk-cap">เพดาน LINE ต่อเดือน (0 = ไม่จำกัด)</label>
                <input className="input" id="wk-cap" type="number" min={0} step={1} value={form.lineCap} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, lineCap: e.target.value })} />
              </div>
            </form>
            <div className="wk-test-box" id="wk-test-box">
              <label className="switch">
                <input type="checkbox" id="wk-test" checked={form.testMode} disabled={saving} onChange={(e) => setForm((f) => f && { ...f, testMode: e.target.checked })} />
                <span />
                โหมดทดสอบ (ส่งทุกข้อความไปห้องทดสอบแทนลูกค้าจริง)
              </label>
              <p className="help">ส่งทุกข้อความไปห้องทดสอบห้องแรก พร้อมคำนำหน้า [ทดสอบ → ชื่อลูกค้า]</p>
              <div>
                <div className="sub"><b>ห้องทดสอบ</b></div>
                {form.testMsIds.length ? (
                  <div className="toolbar" id="wk-rooms" style={{ marginTop: 6 }}>
                    {form.testMsIds.map((id) => (
                      <button key={id} type="button" className="chip active" data-room={id} title="กดเพื่อเอาออก" disabled={saving}
                        style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%' }} onClick={() => setForm((f) => f && { ...f, testMsIds: toggleRoom(f.testMsIds, id) })}>
                        {label(id)} ✕
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="help">ยังไม่ได้เลือกห้องทดสอบ — โหมดทดสอบจะไม่ส่งข้อความใด ๆ</p>
                )}
              </div>
              <form className="inline-form" id="wk-room-search" onSubmit={(e) => void onSearch(e)}>
                <input className="input" id="wk-room-q" type="search" placeholder="ค้นห้องทดสอบด้วยชื่อลูกค้าในแชต (อย่างน้อย 2 ตัวอักษร)" value={q} onChange={(e) => setQ(e.target.value)} />
                <button className="btn" disabled={searching}>{searching ? 'กำลังค้น…' : 'ค้นหา'}</button>
              </form>
              {rooms ? (
                rooms.length ? (
                  <div id="wk-room-results">
                    {rooms.map((r) => {
                      const on = form.testMsIds.includes(r.ms_id);
                      return (
                        <div key={r.ms_id} className="list-row" data-room-result={r.ms_id}>
                          <div>{roomLabel(r)}<div className="sub">ข้อความล่าสุด {stamp(r.last_time)}</div></div>
                          <button type="button" className={`btn sm${on ? ' danger' : ''}`} disabled={saving} onClick={() => setForm((f) => f && { ...f, testMsIds: toggleRoom(f.testMsIds, r.ms_id) })}>
                            {on ? 'เอาออก' : 'เพิ่ม'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="help">ไม่พบห้องที่ตรงกับคำค้น</p>
                )
              ) : null}
            </div>
            {formErr ? <div className="login-err">{formErr}</div> : null}
          </div>
          <div className="wk-foot">
            {changes ? <span className="sub" id="wk-dirty">ยังไม่ได้บันทึก {changes} รายการ</span> : null}
            <button className="btn primary" id="wk-save" form="wk-form" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า'}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 3: แก้ import ใน `SetupPage.tsx`** — บรรทัด `import { TemplatePanel, WorkerPanel } from './OutreachPanels';` → `import { WorkerPanel } from './WorkerPanel';` และลบ `<TemplatePanel />` ออกจาก JSX

- [ ] **Step 4: CSS** — เติมใน `styles/app.css` ต่อจากบล็อก `/templates` ของ Task 7

```css
/* ---------- แท็บ Worker ส่งข้อความ (/setup?tab=worker) ---------- */
.wk { display: flex; flex-direction: column; gap: 16px; }
.wk-banner a { color: inherit; font-weight: 600; }
.wk-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.wk-stat {
  display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; background: var(--surface);
  border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm);
}
.wk-stat b { font-size: 20px; }
.wk-workers { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.wk-card { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius); }
.wk-card.primary { border-color: var(--accent); }
.wk-card-h { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wk-card-h .badge { margin-left: auto; }
.wk-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--bad); }
.wk-dot.on { background: var(--ok); }
.wk-facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0; }
.wk-facts dt { font-size: 12px; color: var(--muted); }
.wk-facts dd { margin: 0; font-size: 13px; }
.wk .bad { color: var(--bad); }
.wk-err summary { cursor: pointer; color: var(--bad); font-size: 13px; }
.wk-set { display: flex; flex-direction: column; gap: 14px; }
.wk-test-box { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: var(--radius); background: var(--fill-2); }
.wk-foot { display: flex; justify-content: flex-end; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid var(--divider); }
```

และในบล็อก `@media (max-width: 760px)` สุดท้าย (ต่อจากกฎ `/templates`):

```css
  .wk-stats, .wk-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wk-workers { grid-template-columns: 1fr; }
```

- [ ] **Step 5: ตรวจ** — `npm run typecheck` / `npm run lint` → ผ่าน · `grep -rn "OutreachPanels" components app lib e2e` ต้องไม่เจอ

- [ ] **Step 6: Commit**

```bash
git add components/setup styles/app.css
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): worker tab with stats, worker cards and send settings" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: แท็บทีมเซลล์ + tag JST (`components/setup/TeamTab.tsx`)

**Files:**
- Create: `components/setup/TeamTab.tsx`
- Modify: `styles/app.css`
- (Task 11 ลบ `TeamPanel` / `TagPanel` เดิมออกจาก `SetupPage.tsx`)

กติกาเดิมทั้งหมด (`addMember`, `setMemberActive`, `getJstAdminTags`, `getMemberTags`, `setMemberTags`, `activeToggle`, `tagChoices`, `tagsChanged`, `withMemberTags`) — ต่างจากเดิม: tag แสดงเป็นชิปในแถวของเซลล์ และ "แก้ tag" ขยายแถวนั้น (แก้ได้ทีละแถว) · id: `#team-panel` `[data-rep]` `[data-tags]` `[data-tag-edit]` `#tag-edit` `[data-tag]` `#tag-save` `#tag-cancel` `#rep-form` `#rep-email` `#rep-role` `[data-member]`

- [ ] **Step 1: เขียน `components/setup/TeamTab.tsx`**

```tsx
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { mapTeamRow } from '@/lib/api/map';
import { addMember, getJstAdminTags, getMemberTags, setMemberActive, setMemberTags } from '@/lib/api/rpc';
import type { JstTagRow, MemberTagsRow, Role } from '@/lib/api/types';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import { activeToggle, ownedCount, roleLabel, tagChoices, tagsChanged, tagsOf, toggleTag, withMemberTags } from '@/lib/domain/setup';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * แท็บทีมเซลล์ + tag JST (spec 2026-12-14 ข้อ 6) = การ์ดทีม (dsales_team / add_member / set_member_active)
 * รวมกับการผูก tag Admin_* (dsales_jst_admin_tags / dsales_member_tags / dsales_set_member_tags) — tag ละ 1 เจ้าของ
 * บันทึก tag แล้ว DB อัปเดตเจ้าของลูกค้าที่มี tag นั้นทันที → ระหว่างบันทึกปุ่ม/ชิป disabled + "กำลังบันทึก…"
 */
export function TeamTab() {
  const { reps, leads, meId, live } = useAppState();
  const { dispatch, toast, toastError, once, handleAuthError } = useActions();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('sales');
  const [tags, setTags] = useState<JstTagRow[] | null>(live ? null : []);
  const [memberTags, setMemberTagsState] = useState<MemberTagsRow[]>([]);
  const [tagErr, setTagErr] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);

  useEffect(() => {
    if (!live) return;
    let alive = true;
    Promise.all([getJstAdminTags(), getMemberTags()]).then(
      ([t, m]) => {
        if (!alive) return;
        setTags(t || []);
        setMemberTagsState(m || []);
      },
      (e: unknown) => {
        if (!alive || handleAuthError(e)) return;
        setTagErr('โหลด tag ไม่สำเร็จ: ' + errorMessage(e));
        setTags([]);
      },
    );
    return () => {
      alive = false;
    };
  }, [live, handleAuthError]);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim()) return;
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('add-member', async () => {
      try {
        const m = await addMember(email, role);
        dispatch({ type: 'upsertRep', rep: mapTeamRow(m) });
        setEmail('');
        toast('เพิ่มเซลล์แล้ว');
      } catch (err) {
        toastError(err);
      }
    });
  }

  async function onToggle(id: string, next: boolean) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once(`member-active:${id}`, async () => {
      try {
        await setMemberActive(id, next);
        const r = reps.find((x) => x.id === id);
        if (r) dispatch({ type: 'upsertRep', rep: { ...r, active: next } });
        dispatch({ type: 'invalidatePool' }); // ปิด/เปิดใช้งาน = ลูกค้าตาม tag ของคนนี้เปลี่ยนเจ้าของทันที
        toast(next ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว');
      } catch (err) {
        toastError(err);
      }
    });
  }

  function startEdit(id: string) {
    setEditing(id);
    setSelected(tagsOf(memberTags, id));
  }

  async function onSaveTags(userId: string) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    await once('member-tags', async () => {
      setSavingTags(true);
      try {
        const next = await setMemberTags(userId, selected);
        setMemberTagsState((m) => withMemberTags(m, userId, next || []));
        dispatch({ type: 'invalidatePool' });
        setEditing(null);
        toast('บันทึก tag แล้ว · คำนวณลูกค้าของเซลล์ใหม่แล้ว');
      } catch (e) {
        toastError(e);
      } finally {
        setSavingTags(false);
      }
    });
  }

  return (
    <div className="panel" id="team-panel">
      <div className="panel-h"><h2>ทีมเซลล์ + tag JST</h2></div>
      <div className="panel-b">
        <p className="help">tag Admin_* ของห้องแชตใน JST ที่ผูกกับเซลล์ = ลูกค้าในห้องที่ติด tag นั้นเป็น &quot;ลูกค้าของฉัน&quot; ของเซลล์คนนั้น (1 tag มีเจ้าของได้คนเดียว)</p>
        {tagErr ? <div className="login-err">{tagErr}</div> : null}
        {reps.map((r) => {
          const t = activeToggle(r, meId);
          const mine = tagsOf(memberTags, r.id);
          const isEdit = editing === r.id;
          const choices = isEdit ? tagChoices(tags || [], memberTags, r.id, selected, reps) : [];
          return (
            <div key={r.id} className={`team-row${isEdit ? ' editing' : ''}`} data-rep={r.id}>
              <div className="list-row">
                <div>
                  <b>{r.name}</b>
                  {r.email ? <div className="sub">{r.email}</div> : null}
                </div>
                <span className="tag">{roleLabel(r.role)}</span>
                {r.active === false ? <span className="badge s-lost plain">ปิดใช้งาน</span> : null}
                <span className="team-tags" data-tags>
                  {tags === null ? <span className="sub">กำลังโหลด tag…</span> : mine.length ? mine.map((x) => <span key={x} className="tag self">{x}</span>) : <span className="sub">ไม่มี tag</span>}
                </span>
                <span className="sub">{ownedCount(leads, r.id)} ลีด</span>
                {tags !== null && !isEdit ? (
                  <button type="button" className="btn sm" data-tag-edit={r.id} disabled={savingTags || editing !== null} onClick={() => startEdit(r.id)}>แก้ tag</button>
                ) : null}
                {t ? <button type="button" className="btn sm" data-member={r.id} onClick={() => void onToggle(r.id, t.next)}>{t.text}</button> : null}
              </div>
              {isEdit ? (
                <div className="team-tag-edit" id="tag-edit">
                  {choices.length ? (
                    <div className="toolbar">
                      {choices.map((c) => (
                        <button
                          key={c.tag} type="button" className={`chip ${c.selected ? 'active' : ''}`} data-tag={c.tag}
                          disabled={savingTags || !!c.owner} title={c.owner ? `เป็นของ ${c.owner}` : undefined}
                          onClick={() => setSelected((s) => toggleTag(s, c.tag))}
                        >
                          {c.tag} ({c.sessions.toLocaleString('th-TH')})
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="empty" style={{ padding: 16 }}>ไม่พบ tag Admin_* ใน JST</div>
                  )}
                  <div className="toolbar">
                    <button type="button" className="btn primary sm" id="tag-save" disabled={savingTags || !tagsChanged(selected, mine)} onClick={() => void onSaveTags(r.id)}>
                      {savingTags ? 'กำลังบันทึก…' : 'บันทึก tag'}
                    </button>
                    <button type="button" className="btn sm" id="tag-cancel" disabled={savingTags} onClick={() => setEditing(null)}>ยกเลิก</button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
        <form className="inline-form" id="rep-form" onSubmit={(e) => void onAdd(e)}>
          <input className="input" id="rep-email" type="email" placeholder="อีเมลเซลล์ (บัญชีที่ใช้ล็อกอิน)" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="select" id="rep-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="sales">เซลล์</option>
            <option value="admin">หัวหน้า</option>
          </select>
          <button className="btn primary">เพิ่ม</button>
        </form>
        <p className="help" style={{ marginTop: 10 }}>เพิ่มได้เฉพาะอีเมลที่มีบัญชีพนักงานในระบบแล้ว บัญชีที่ไม่อยู่ในรายชื่อนี้หรือถูกปิดใช้งานจะเข้าใช้งานไม่ได้</p>
        <p className="help" style={{ marginTop: 6 }}>บันทึก tag แล้วลูกค้าที่มี tag นั้นย้ายไปอยู่ใน &ldquo;ลูกค้าของฉัน&rdquo; ของเซลล์ทันที (tag ที่เพิ่งติดใหม่ใน JST จะเข้ามาในรอบอัปเดตถัดไป 07:05 / 12:05 / 16:05 น.)</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: CSS** — ต่อจากบล็อก Worker ใน `styles/app.css`

```css
/* ---------- แท็บทีมเซลล์ + tag JST ---------- */
.team-row { border-bottom: 1px solid var(--divider); }
.team-row .list-row { border-bottom: 0; flex-wrap: wrap; }
.team-row.editing { background: var(--fill-2); margin: 0 -16px; padding: 0 16px; }
.team-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.team-tag-edit { display: flex; flex-direction: column; gap: 10px; padding: 4px 0 12px; }
```

- [ ] **Step 3: ตรวจ** — `npm run typecheck` / `npm run lint` → ผ่าน

- [ ] **Step 4: Commit**

```bash
git add components/setup/TeamTab.tsx styles/app.css
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): team tab with JST tags edited per rep" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: `/setup` เป็นแท็บ

**Files:**
- Modify: `components/setup/SetupPage.tsx` (เขียนใหม่ทั้งไฟล์ — `CampaignPanel` คงเดิมทุกบรรทัด)
- Modify: `app/(app)/setup/page.tsx` (Suspense)
- Modify: `styles/app.css`

- [ ] **Step 1: เขียน `components/setup/SetupPage.tsx` ทั้งไฟล์**

```tsx
'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { setCampaignClaimMode } from '@/lib/api/rpc';
import type { Campaign, ClaimMode } from '@/lib/api/types';
import { BRAND, FIXTURE_NO_WRITE, MODES } from '@/lib/constants';
import { SETUP_TABS, setupTabFromSearch, setupTabSearch, type SetupTab } from '@/lib/domain/setup';
import { fmtDate } from '@/lib/format';
import { useActions, useAppState } from '@/lib/state/AppProvider';
import { TeamTab } from './TeamTab';
import { WorkerPanel } from './WorkerPanel';

/**
 * ตั้งค่า (renderSetup L369-382) หัวหน้าเท่านั้น — spec 2026-12-14 ข้อ 6: 3 แท็บ ?tab=team (ค่าเริ่ม) / campaigns / worker
 * - ทีมเซลล์ + tag JST รวมเป็นแท็บเดียว (TeamTab), แคมเปญ = การ์ดเดิม (ยังเทียบกับ prototype), Worker (WorkerPanel)
 * - Template ข้อความย้ายไป /templates แล้ว (บรรทัดแจ้งเหนือแท็บ)
 * - ไม่มีการ์ด "ข้อมูลตัวอย่าง" (รีเซ็ต localStorage ของโหมดตัวอย่าง)
 */
export function SetupPage() {
  const tab = setupTabFromSearch(useSearchParams().toString());
  const go = (t: SetupTab) => {
    if (t === tab) return;
    // state = null ให้ useSearchParams render แท็บใหม่เอง (แบบ MineTabs)
    window.history.replaceState(null, '', `${window.location.pathname}${setupTabSearch(t, window.location.search)}`);
  };
  return (
    <div className="setup">
      <div className="setup-moved" id="setup-moved">
        Template ข้อความ ย้ายไปอยู่เมนู Tool › Template ข้อความ แล้ว <Link href="/templates">ไปที่ Template →</Link>
      </div>
      <div className="seg setup-tabs" role="tablist" id="setup-tabs">
        {SETUP_TABS.map((t) => (
          <button
            key={t.key} type="button" role="tab" id={`setup-tab-${t.key}`} aria-controls="setup-panel" aria-selected={tab === t.key}
            className={tab === t.key ? 'active' : ''} data-tab={t.key} onClick={() => go(t.key)}
          >
            <span className="lbl-long">{t.long}</span>
            <span className="lbl-short">{t.short}</span>
          </button>
        ))}
      </div>
      <div className="settings setup-panel" role="tabpanel" id="setup-panel" aria-labelledby={`setup-tab-${tab}`}>
        {tab === 'team' ? <TeamTab /> : tab === 'campaigns' ? <CampaignPanel /> : <WorkerPanel />}
      </div>
    </div>
  );
}

function CampaignPanel() {
  const { campaigns, live } = useAppState();
  const { dispatch, toast, handleAuthError } = useActions();
  // แคมเปญที่กำลังบันทึก: ล็อกช่องเลือกไว้จนเสร็จ กันเปลี่ยนซ้อนแล้วคืนค่าผิดเมื่อครั้งแรกล้ม
  const [saving, setSaving] = useState<string | null>(null);

  async function onMode(c: Campaign, mode: ClaimMode) {
    if (!live) {
      toast(FIXTURE_NO_WRITE);
      return;
    }
    if (saving) return;
    setSaving(c.id);
    dispatch({ type: 'upsertCampaign', campaign: { ...c, claimMode: mode } }); // L898: เปลี่ยนใน state ก่อน แล้วค่อยบันทึก
    try {
      await setCampaignClaimMode(c.id, mode);
      toast('บันทึกวิธีจองลีดแล้ว');
    } catch (e) {
      dispatch({ type: 'upsertCampaign', campaign: c });
      if (!handleAuthError(e)) toast('บันทึกไม่สำเร็จ');
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-h"><h2>แคมเปญ</h2></div>
      <div className="panel-b">
        {campaigns.map((c) => (
          <div key={c.id} className="list-row">
            <div><b>{c.name}</b><div className="sub">{fmtDate(c.start)} – {fmtDate(c.end)}</div></div>
            <span className={`tag ${c.brand === 'bebeplay' ? 'bebe' : 'host'}`}>{BRAND[c.brand]}</span>
            <select className="select" data-claimmode={c.id} aria-label="วิธีจองลีด" value={c.claimMode || 'self'} disabled={saving === c.id} onChange={(e) => void onMode(c, e.target.value as ClaimMode)}>
              {(Object.keys(MODES) as ClaimMode[]).map((k) => <option key={k} value={k}>{MODES[k]}</option>)}
            </select>
          </div>
        ))}
        <p className="help" style={{ marginTop: 10 }}>สร้างแคมเปญใหม่ได้ที่เมนู แคมเปญ → Bebeplay / Hosttail (เฉพาะหัวหน้า)</p>
      </div>
    </div>
  );
}
```

ก่อน commit ให้เทียบ `CampaignPanel` กับของเดิม: `git show HEAD~3:components/setup/SetupPage.tsx` (หรือ commit ก่อน Task 9) — ต้องเหมือนกันทุกบรรทัด (e2e เทียบข้อความกับ prototype)

- [ ] **Step 2: Suspense** — `app/(app)/setup/page.tsx` ทั้งไฟล์ (useSearchParams ต้องอยู่ใน Suspense ตอน prerender เหมือน `/mine`)

```tsx
'use client';

import { Suspense, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SetupPage } from '@/components/setup/SetupPage';
import { useApp } from '@/lib/state/AppProvider';

export default function Page() {
  const { state } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!state.isAdmin) router.replace('/leads'); // หลังบ้านเฉพาะหัวหน้า (prototype route L140)
  }, [state.isAdmin, router]);
  if (!state.isAdmin) return null;
  // SetupPage อ่านแท็บด้วย useSearchParams → ต้องอยู่ใน Suspense ตอน prerender
  return (
    <Suspense fallback={null}>
      <SetupPage />
    </Suspense>
  );
}
```

- [ ] **Step 3: CSS** — ต่อจากบล็อกทีมใน `styles/app.css`

```css
/* ---------- /setup แบบแท็บ ---------- */
.setup { display: flex; flex-direction: column; gap: 16px; max-width: 1100px; }
.setup-moved { padding: 10px 14px; border-radius: var(--radius); background: var(--info-soft); color: var(--info); font-size: 13px; }
.setup-moved a { color: inherit; font-weight: 600; margin-left: 6px; }
.setup-tabs { align-self: flex-start; }
.settings.setup-panel { grid-template-columns: minmax(0, 1fr); }
```

และในบล็อก `@media (max-width: 760px)` สุดท้าย:

```css
  .setup-tabs { align-self: stretch; }
```

- [ ] **Step 4: ตรวจ**

Run: `npm run typecheck` / `npm run lint` / `npx vitest run` → ผ่าน
Run: `npm run build` → ผ่าน (ไม่มี error เรื่อง useSearchParams/Suspense)
เปิด `/setup`, `/setup?tab=campaigns`, `/setup?tab=worker` ด้วย dev server โหมด fixture ที่ 1440 และ 390: กดแท็บแล้ว URL เปลี่ยน, มือถือชื่อแท็บสั้น ทีม / แคมเปญ / Worker อยู่แถวเดียว แล้วหยุด dev server ที่เริ่มเอง

- [ ] **Step 5: Commit**

```bash
git add components/setup/SetupPage.tsx "app/(app)/setup/page.tsx" styles/app.css
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "feat(web): setup page as team, campaign and worker tabs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 12: e2e + baseline

**Files:**
- Modify: `e2e/outreach.spec.ts` (แทนเทสต์ `'setup shows the Template and Worker cards'` บรรทัด ~194-237)
- Modify: `e2e/visual-parity.spec.ts` (`openLegacyShell` บรรทัด ~70-86, `setupText` บรรทัด ~611-625, เทสต์ setup บรรทัด ~657-669)
- Modify: `e2e/mobile-fit.spec.ts` (บรรทัด 7 และ 145)
- Update: baseline ใน `e2e/__screenshots__/`

- [ ] **Step 1: `e2e/outreach.spec.ts`** — ลบเทสต์ `'setup shows the Template and Worker cards'` ทั้งก้อน แล้ววาง 2 เทสต์นี้แทนที่ (อยู่ใน `for (const s of SIZES)` เดิม จึงรันทั้ง 390 และ 1440)

```ts
    test('templates page: list, filters, editor, preview and validation', async ({ page }) => {
      await page.goto(`${APP}/templates`);
      const cards = page.locator('#tpl-list [data-tpl]');
      await expect(cards).toHaveCount(4, { timeout: 60_000 });
      await expect(page.locator('[data-tpl-scope]')).toHaveText(['ทั้งหมด 4', 'Bebeplay 3', 'Hosttail 1']);
      await expect(page.locator('[data-tpl=tpl-bebe-1]')).toContainText('ใช้ส่งแล้ว 2 ชุด');
      await expect(page.locator('[data-tpl=tpl-bebe-3]')).toContainText('ยังไม่เคยใช้ส่ง');
      await expect(page.locator('[data-tpl=tpl-bebe-3] [data-aud]')).toHaveText(['ลูกค้าใหม่']);
      await settle(page);
      await unclip(page);
      await expect.soft(page.locator('#view')).toHaveScreenshot(['app', `templates-${s.tag}.png`], OWN);

      // ตัวกรอง
      await page.locator('[data-tpl-scope=hosttail]').click();
      await expect(cards).toHaveCount(1);
      await page.locator('[data-tpl-scope=all]').click();
      await page.locator('[data-aud-filter=new_lead]').click();
      await expect(cards).toHaveCount(2);
      await page.locator('[data-aud-filter=all]').click();
      await page.locator('#tpl-status').selectOption('inactive');
      await expect(cards).toHaveCount(1);
      await page.locator('#tpl-status').selectOption('all');
      await page.locator('#tpl-q').fill('ทาสแมว');
      await expect(cards).toHaveCount(1);
      await page.locator('#tpl-q').fill('ไม่มีคำนี้');
      await expect(page.locator('#tpl-list .empty')).toHaveText('ไม่มี template ที่ตรงกับตัวกรอง');
      await page.locator('#tpl-q').fill('');

      // แก้ template: ถูกใช้ที่ไหน, แทรกตัวแปรที่ cursor, ตัวอย่างลูกค้าเก่า/ใหม่, ตัวแปรที่ไม่รู้จัก
      await page.locator('[data-tpl=tpl-bebe-1]').click();
      await expect(page.locator('#tpl-form')).toBeVisible();
      await expect(page.locator('#tpl-form h2')).toHaveText('แก้ไข template');
      await expect(page.locator('#tpl-name')).toHaveValue('ทักลูกค้าเก่า 6 เดือน');
      await expect(page.locator('#tpl-usage')).toContainText('ส่งเป็นชุดแล้ว 2 ชุด');
      await expect(page.locator('#tpl-usage')).toContainText('ยังไม่ได้เป็นค่าเริ่มต้นของกลุ่ม RFM ใด');
      await page.locator('#tpl-body').fill('สวัสดี  ครับ');
      await page.locator('#tpl-body').evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7));
      await page.locator('[data-tpl-var="{ชื่อ}"]').click();
      await expect(page.locator('#tpl-body')).toHaveValue('สวัสดี {ชื่อ} ครับ');
      await page.locator('#tpl-body').fill('ชอบ {สินค้าล่าสุด} จาก {โฆษณา}');
      await expect(page.locator('#tpl-preview .tpl-bubble')).toContainText('เตียงนอนเด็กรุ่นคลาสสิก');
      await expect(page.locator('#tpl-preview .tpl-bubble')).not.toContainText('VDO');
      await page.locator('[data-tpl-view=new_lead]').click();
      await expect(page.locator('#tpl-preview .tpl-bubble')).toContainText('VDO น้องอคิณ');
      await expect(page.locator('#tpl-preview .tpl-bubble')).not.toContainText('เตียง');
      await page.locator('#tpl-body').fill('สวัสดี {ชื่อ} จาก {ร้าน} {ส่วนลด}');
      await expect(page.locator('#tpl-preview')).toContainText('ไม่รู้จักตัวแปร {ส่วนลด}');
      if (s.tag === 'mobile') {
        await expect.soft(page.locator('#tpl-form')).toHaveScreenshot(['app', 'templates-sheet-mobile.png'], OWN);
      }

      if (s.tag === 'desktop') {
        // แก้ค้างแล้วกดการ์ดอื่น → เตือน (มือถือแผงแก้ไขเป็น sheet ทับรายการ กดการ์ดอื่นไม่ได้)
        await page.locator('[data-tpl=tpl-host-1]').click();
        await expect(page.locator('#tpl-dirty')).toBeVisible();
        await page.locator('#tpl-keep').click();
        await expect(page.locator('#tpl-dirty')).toHaveCount(0);
        await expect(page.locator('#tpl-name')).toHaveValue('ทักลูกค้าเก่า 6 เดือน');
        await page.locator('[data-tpl=tpl-host-1]').click();
        await page.locator('#tpl-discard').click();
        await expect(page.locator('#tpl-name')).toHaveValue('ทาสแมวกลับมาซื้อ');
        await expect(page.locator('[data-tpl=tpl-host-1]')).toHaveAttribute('aria-pressed', 'true');
      } else {
        await page.locator('#tpl-cancel').click();
        await expect(page.locator('#tpl-form')).toBeHidden();
      }

      // สร้างใหม่: ตรวจชื่อ / กลุ่ม แล้วบันทึก (fixture ไม่เขียน)
      await page.locator('#tpl-new').click();
      await expect(page.locator('#tpl-form h2')).toHaveText('สร้าง template ใหม่');
      await expect(page.locator('#tpl-usage')).toHaveCount(0);
      await page.locator('#tpl-body').fill('ทดสอบ');
      await page.locator('#tpl-save').click();
      await expect(page.locator('#tpl-form .login-err')).toHaveText('ใส่ชื่อ template');
      await page.locator('#tpl-name').fill('ทดสอบ');
      await page.locator('[data-tpl-aud=customer]').uncheck();
      await page.locator('[data-tpl-aud=new_lead]').uncheck();
      await page.locator('#tpl-save').click();
      await expect(page.locator('#tpl-form .login-err')).toHaveText('เลือกอย่างน้อย 1 กลุ่ม');
      await page.locator('[data-tpl-aud=new_lead]').check();
      await page.locator('#tpl-save').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });

    test('setup worker tab: banner, stats, worker cards and settings', async ({ page }) => {
      await page.goto(`${APP}/setup?tab=worker`);
      await expect(page.locator('#wk-stats')).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('#setup-tab-worker')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#wk-banner')).toContainText('โหมดทดสอบเปิดอยู่ · ข้อความทุกอันส่งไปห้องทดสอบ Dev MPD');
      await expect(page.locator('#wk-stats .wk-stat b')).toHaveText(['1', '1', '2', '14 / ไม่จำกัด']);
      await expect(page.locator('#wk-panel .panel-h h2')).toHaveText(['เครื่องที่ส่งข้อความ', 'ตั้งค่าการส่ง']);
      await expect(page.locator('[data-worker=office-pc-1]')).toContainText('ออนไลน์');
      await expect(page.locator('[data-worker=office-pc-1] .badge')).toHaveText('กำลังทำงาน');
      await expect(page.locator('[data-worker=vercel] [data-role]')).toHaveText('ตัวหลัก');
      await expect(page.locator('[data-worker=office-pc-1] [data-role]')).toHaveText('ตัวสำรอง');
      await expect(page.locator('[data-worker=vercel] [data-act=primary]')).toHaveCount(0);
      await settle(page);
      await unclip(page);
      await expect.soft(page.locator('#view')).toHaveScreenshot(['app', `setup-worker-${s.tag}.png`], OWN);
      await page.locator('[data-worker=office-pc-1] [data-act=primary]').click();
      await expect(page.locator('[data-worker=office-pc-1] [data-act=primary]')).toHaveText('ยืนยัน: ให้ office-pc-1 ส่งข้อความแทนตัวอื่น');
      await page.locator('[data-worker=office-pc-1] [data-act=primary]').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
      await expect(page.locator('#wk-interval')).toHaveValue('60');
      await expect(page.locator('#wk-test')).toBeChecked();
      await expect(page.locator('#wk-dirty')).toHaveCount(0);
      await expect(page.locator('#wk-rooms [data-room]')).toHaveText(['Dev MPD · LINE · bebeplayspace (900001) ✕']);
      await page.locator('#wk-room-q').fill('Dev');
      await page.locator('#wk-room-search button').click();
      await expect(page.locator('[data-room-result]')).toHaveCount(2);
      await page.locator('[data-room-result="900002"] button').click();
      await expect(page.locator('#wk-rooms [data-room]')).toHaveCount(2);
      await expect(page.locator('#wk-dirty')).toHaveText('ยังไม่ได้บันทึก 1 รายการ');
      await page.locator('#wk-interval').fill('3');
      await expect(page.locator('#wk-dirty')).toHaveText('ยังไม่ได้บันทึก 2 รายการ');
      await page.locator('#wk-save').click();
      await expect(page.locator('#wk-panel .login-err')).toContainText('5–3600');
      await page.locator('#wk-interval').fill('90');
      await page.locator('#wk-save').click();
      await expect(page.locator('#toast')).toHaveText(FIXTURE_NO_WRITE);
    });
```

(`settle` / `unclip` / `OWN` / `FIXTURE_NO_WRITE` มีอยู่แล้วในไฟล์)

- [ ] **Step 2: `e2e/visual-parity.spec.ts`**

(ก) `openLegacyShell`: prototype ไม่มีเมนู Template — ฉีดเพิ่มต่อจากเมนูตั้งค่า (เหมือนที่ฉีดกลุ่ม "ฐานลูกค้าเก่า") โดยเติมในฟังก์ชัน `page.evaluate` เดิม ก่อนบรรทัด `const label = document.querySelector('#me-label');`

```ts
    document.querySelector('.nav-item[data-route="setup"]')?.insertAdjacentHTML(
      'afterend',
      `<a class="nav-item" href="#templates" data-route="templates"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${chat}"></path></svg><span>Template ข้อความ</span></a>`,
    );
```

และเปลี่ยนพารามิเตอร์ของ `page.evaluate` เป็น `({ person, list, send, rfm, chat })` กับอาร์กิวเมนต์ท้ายเป็น `{ person: PATHS.person, list: PATHS.list, send: PATHS.send, rfm: PATHS.rfm, chat: PATHS.chat }` · แก้คอมเมนต์เหนือบรรทัดเป็น `// ส่วนที่เว็บใหม่ตั้งใจต่างจาก prototype: กลุ่มเมนู "ฐานลูกค้าเก่า" (+ กลุ่ม RFM, ส่งข้อความ), เมนู Template ข้อความ และกล่อง me แบบล็อกอินแล้ว`

(ข) แทนฟังก์ชัน `setupText` ทั้งก้อนด้วย

```ts
/** การ์ดแคมเปญของหน้าตั้งค่า (prototype = การ์ดที่ 2 ใน .settings, เว็บใหม่ = แท็บแคมเปญ) — รายชื่อทีมไม่เทียบแล้ว (แถวมีชิป tag) */
async function campaignText(page: Page, panel: string) {
  return page.evaluate((sel) => {
    const t = (el: Element | null) => ((el instanceof HTMLElement ? el.innerText : el?.textContent) ?? '').replace(/\s+/g, ' ').trim();
    const p = document.querySelector(sel);
    return {
      head: t(p?.querySelector('.panel-h') ?? null),
      campaigns: Array.from(p?.querySelectorAll('.list-row') ?? []).map((r) => {
        const s = r.querySelector('select') as HTMLSelectElement | null;
        return `${t(r.querySelector('div'))}|${t(r.querySelector('.tag'))}|${s?.value}|${Array.from(s?.options ?? []).map((o) => o.text).join(',')}`;
      }),
      help: t(p?.querySelector('.help') ?? null),
    };
  }, panel);
}
```

(ค) แทนเทสต์ `'setup matches the prototype for the team list and the campaign panel'` ทั้งก้อนด้วย

```ts
    test('setup: the campaign tab matches the prototype; team tab and tabs', async ({ page }) => {
      await openLegacyRoute(page, '#setup', '.settings');
      const legacy = await campaignText(page, '.settings > .panel:nth-child(2)');
      expect(legacy.head).toBe('แคมเปญ');
      expect(legacy.campaigns.length).toBeGreaterThan(0);
      await openAppRoute(page, '/setup?tab=campaigns', '#setup-panel > .panel');
      expect(await campaignText(page, '#setup-panel > .panel')).toEqual(legacy);
      await expect.soft(page.locator('#setup-panel > .panel')).toHaveScreenshot(`setup-campaigns-${s.tag}.png`, shotC2(`setup-campaigns-${s.tag}`));

      await openAppRoute(page, '/setup', '#team-panel');
      await expect(page.locator('#setup-tabs [role=tab]')).toHaveCount(3);
      await expect(page.locator('#setup-tab-team')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#setup-panel .panel-h h2')).toHaveText(['ทีมเซลล์ + tag JST']);
      await expect(page.locator('#team-panel [data-rep]')).toHaveCount(4);
      await expect(page.locator('#team-panel [data-rep] [data-tags]').first()).toHaveText('ไม่มี tag');
      await expect(page.locator('#rep-email')).toHaveAttribute('type', 'email');
      await expect(page.locator('#reset')).toHaveCount(0);
      await expect(page.locator('#setup-moved a')).toHaveAttribute('href', '/templates');
      await page.locator('#team-panel [data-tag-edit]').first().click();
      await expect(page.locator('#tag-edit .empty')).toHaveText('ไม่พบ tag Admin_* ใน JST');
      await expect(page.locator('#team-panel [data-tag-edit]')).toHaveCount(3);
      await page.locator('#tag-cancel').click();
      await expect(page.locator('#tag-edit')).toHaveCount(0);
      await unclipView(page);
      await expect.soft(page.locator('.setup')).toHaveScreenshot(['app', `setup-${s.tag}.png`], SELF);

      await page.locator('#setup-tab-worker').click();
      await expect(page).toHaveURL(/\/setup\?tab=worker$/);
      await expect(page.locator('#wk-stats')).toBeVisible();
    });
```

(`[data-tag-edit]` ซ่อนของแถวที่กำลังแก้ → เหลือ 3 จาก 4 แถว · โหมด fixture ไม่มี tag จาก JST)

- [ ] **Step 3: `e2e/mobile-fit.spec.ts`**

บรรทัด 7:

```ts
const PAGES = ['/leads', '/mine', '/mine?tab=new', '/pool', '/rfm', '/outreach', '/campaigns/bebeplay', '/campaigns/hosttail', '/dashboard', '/setup', '/setup?tab=campaigns', '/setup?tab=worker', '/templates'];
```

บรรทัด 145: `await expect(items).toHaveCount(10);` และแก้คอมเมนต์บรรทัด ~11 เป็น `// เมนูครบทุกแบรนด์ (10 เมนู)`

- [ ] **Step 4: รันเทสต์ที่แก้**

Run: `npx playwright test e2e/outreach.spec.ts e2e/visual-parity.spec.ts e2e/mobile-fit.spec.ts e2e/new-leads.spec.ts`
Expected: ข้อความ/DOM ผ่านทั้งหมด · ภาพที่ล้ม = ภาพของหน้าที่ตั้งใจเปลี่ยน (`setup-*`, `setup-campaigns-*`, ภาพที่มี sidebar) และภาพใหม่ที่ยังไม่มี baseline (`templates-*`, `setup-worker-*`)
ถ้าเทสต์ข้อความล้ม: แก้โค้ด/เทสต์จนผ่านก่อน ห้ามอัปเดต baseline ทับปัญหา

- [ ] **Step 5: อัปเดต baseline แล้วตรวจด้วยตา**

Run: `npx playwright test e2e/outreach.spec.ts e2e/visual-parity.spec.ts --update-snapshots=changed`
เปิดภาพที่เปลี่ยน/เพิ่ม (`git status e2e/__screenshots__`) ด้วย Read ทีละภาพ: หน้า `/templates` (เดสก์ท็อปมีรายการซ้าย + แผงสร้างใหม่ขวา, มือถือมีแต่รายการ), sheet มือถือ, `/setup` แท็บทีม, แท็บ Worker, การ์ดแคมเปญ — ต้องไม่มีข้อความล้น/ทับกัน และไม่มี baseline อื่นที่ไม่เกี่ยวเปลี่ยน (ภาพ `send-outreach-*` / `outreach-*` ล้มอยู่ก่อนแล้วเพราะฟอนต์ — **ไม่อัปเดต** ถ้าเครื่องนี้โหลดฟอนต์ Google ไม่ได้; ดู "งานค้าง" ใน CLAUDE.md) · ถ้ามีภาพที่ไม่ควรเปลี่ยนถูกเขียนทับ ให้ `git checkout -- <ไฟล์>` คืน
ภาพที่เปลี่ยนเพราะ sidebar มีเมนูเพิ่มถือว่าตั้งใจ

- [ ] **Step 6: รันซ้ำให้ผ่าน** — คำสั่งเดียวกับ Step 4 → PASS ทั้งหมด

- [ ] **Step 7: Commit**

```bash
git add e2e
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "test(e2e): templates page, setup tabs and worker tab" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: เอกสาร

**Files:**
- Modify: `CLAUDE.md`, `docs/DATABASE.md`

- [ ] **Step 1: `CLAUDE.md`**

(ก) Architecture: บรรทัด `(app)/leads|mine|pool|rfm|dashboard|setup/page.tsx` → `(app)/leads|mine|pool|rfm|dashboard|setup|templates/page.tsx` · บรรทัด `setup/SetupPage.tsx …` แทนด้วย

```
  setup/                        # SetupPage (แท็บ ?tab=team|campaigns|worker), TeamTab (ทีม + tag JST), WorkerPanel (แท็บ Worker)
  templates/                    # TemplatesPage (/templates), TemplateList, TemplateEditor
```

และใน `lib/` บรรทัด `domain/` เติม `templates` ในรายการ

(ข) ต่อท้ายรายการ migration (ก่อนบรรทัด `20261123140000_dsales_reset_trial_data.sql`):

```
  - `20261214100000_dsales_template_audience.sql` — **หน้า Template ข้อความ `/templates` + หน้าตั้งค่าแบบแท็บ** (spec `docs/superpowers/specs/2026-12-14-templates-page-setup-tabs-design.md`, แผน `docs/superpowers/plans/2026-12-14-templates-page-setup-tabs.md`): `dsales_templates.audience text[]` (`customer` = Direct Sale / ลูกค้าเก่า, `new_lead` = แท็บลูกค้าใหม่; ค่าเริ่ม = ทั้งคู่, check ไม่ว่าง/ไม่ซ้ำ) · `dsales_template_json` คืน `audience` · `dsales_templates_list(p_brand, p_audience)` (`invalid_audience`) · `dsales_template_save(..., p_audience text[] default null)` (drop ตัว 5 อาร์กิวเมนต์; null = สร้างใหม่ได้ทั้งคู่ / แก้คงค่าเดิม; เรียง + ตัดซ้ำ) · `dsales_template_usage()` หัวหน้า: จำนวนชุดทุก kind + ใช้ล่าสุด · **audience เป็นตัวกรองของเว็บเท่านั้น** (`activeTemplates(ts, brand, audience)` ใน popup Direct Sale = `customer`, popup ลูกค้าใหม่ = `new_lead`; RPC ส่งไม่ตรวจ) · เว็บ: เมนู Tool › Template ข้อความ (`components/templates/`, logic `lib/domain/templates.ts`; มือถือแผงแก้ไขเป็น bottom sheet), `/setup` เป็นแท็บ ทีมเซลล์ + tag JST / แคมเปญ / Worker (`?tab=`, `lib/domain/setup.ts`) — e2e ไม่เทียบรายชื่อทีมกับ prototype แล้ว (เทียบแค่การ์ดแคมเปญ) · หมวดสินค้าของ template มากับแผน 2; test `37_template_audience.sql`
```

(ค) ย่อหน้า e2e ที่บอกว่า "e2e ครอบคลุม … ตั้งค่า …" เติม `/templates` ต่อจาก "ตั้งค่า"

- [ ] **Step 2: `docs/DATABASE.md`**

บรรทัดตาราง `dsales_templates` (บรรทัด ~106): คอลัมน์เป็น `id, brand, name, body, active, audience, created_by, created_at, updated_at`

บรรทัด RPC template (บรรทัด ~190) แทนด้วย

```
| `dsales_templates_list(p_brand, p_audience)` / `dsales_template_save(p_id, p_brand, p_name, p_body, p_active, p_audience)` | template ข้อความต่อแบรนด์ + กลุ่มที่ใช้ (`customer` / `new_lead`; เซลล์เห็นเฉพาะ active; หัวหน้าสร้าง/แก้ — `forbidden`, `invalid_template`, `invalid_audience`, `not_found`) | หน้า `/templates`, popup ส่งข้อความ |
| `dsales_template_usage()` | หัวหน้า: จำนวนชุดส่งต่อ template (ทุก kind) + ใช้ล่าสุด (`forbidden`) | หน้า `/templates` |
```

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md docs/DATABASE.md
git -c user.name=DevTeamMPD -c user.email=dev@mpdgroup.co commit -m "docs: templates page, template audience and setup tabs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: ตรวจทั้งหมดก่อนส่ง

- [ ] `npm test` → ผ่านทั้งหมด (ก่อนงานนี้ 368 tests)
- [ ] `npm run typecheck` และ `npm run lint` → ผ่าน
- [ ] `npm run test:e2e` (background, นาน) → ผ่าน ยกเว้นภาพ `send-outreach-*` / `outreach-*` ที่ล้มอยู่ก่อนแล้ว (ระบุในรายงาน)
- [ ] `npm run build` แล้ว `npm run check:fixtures` (build ใหม่หลัง e2e เสมอ) → ผ่าน
- [ ] `git status` สะอาด, ไม่มี `.screens/` ใน commit (`git log --stat origin/main..HEAD | grep -c .screens` = 0)
- [ ] สรุปให้ controller: commit ทั้งหมด, ผลเทสต์, ภาพ baseline ที่เปลี่ยน, และย้ำว่า migration ยัง **ไม่ได้ apply** จนกว่าผู้ใช้อนุญาต (Task 2b) · **ห้าม push / merge**

---

## หมายเหตุสำหรับ controller

- ลำดับ: 1 → 2 (หยุดถามผู้ใช้เรื่อง apply) → 3 … 14 · Task 3–14 ไม่ต้องรอ apply (ใช้โหมด fixture) แต่ต้อง apply ก่อน merge — เว็บใหม่ส่ง `p_audience` ซึ่ง DB เดิมไม่รู้จัก (`dsales_template_save` จะล้ม, `dsales_templates_list` ที่ไม่ส่ง audience ยังใช้ได้)
- ลำดับ deploy ที่ปลอดภัย: apply migration ก่อน → merge เว็บ (DB ใหม่รับการเรียกแบบเดิมได้: `dsales_templates_list(p_brand)` และ save 5 อาร์กิวเมนต์ยังทำงานผ่าน default)
- Task 9–11 แตะไฟล์ชุดเดียวกัน (`components/setup/*`, `styles/app.css`) — ทำทีละ task ห้ามขนาน
