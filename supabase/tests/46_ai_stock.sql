begin;
-- AI ร่างข้อความ: สต็อกของแบรนด์ (20261222140000) — สิทธิ์สมาชิก + รูปแบบผลลัพธ์. Rolled back.
do $$
declare v_admin uuid; v_out uuid; res jsonb; v_ok boolean;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_out from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_out, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_stock('hosttail'); exception when others then v_ok := sqlerrm = 'not_member'; end;
  assert v_ok, 'non-member -> not_member';
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_ok := false;
  begin perform dsales.dsales_ai_stock('other'); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'unknown brand -> invalid_input';
  res := dsales.dsales_ai_stock('hosttail');
  assert jsonb_array_length(res -> 'rows') > 50 and res ->> 'snapshot' ~ '^\d{4}-\d{2}-\d{2}$', 'hosttail stock rows + snapshot';
  assert not exists (select 1 from jsonb_array_elements(res -> 'rows') r where r ->> 'sku' is null or r ->> 'name' = '' or jsonb_typeof(r -> 'qty') <> 'number'), 'row shape';
  assert jsonb_array_length(dsales.dsales_ai_stock('bebeplay') -> 'rows') > 50, 'bebeplay stock rows';
  reset role;
end $$;
rollback;
