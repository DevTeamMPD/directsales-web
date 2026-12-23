begin;
-- แท็บ "รอเซลล์ตอบ": คำถามที่ AI ตอบไม่ได้ + คำตอบของเซลล์ (20261223110000). Rolled back.
do $$
declare
  v_admin uuid; v_s1 uuid; v_s2 uuid; v_l1 uuid; v_l2 uuid; v_q1 uuid; v_q2 uuid; res jsonb; v_ok boolean;
begin
  select user_id into v_admin from dsales.dsales_members where role = 'admin' and active order by created_at limit 1;
  select id into v_s1 from auth.users where id not in (select user_id from dsales.dsales_members) order by id limit 1;
  select id into v_s2 from auth.users where id not in (select user_id from dsales.dsales_members) and id <> v_s1 order by id limit 1;
  insert into dsales.dsales_members (user_id, role, display_name, active) values (v_s1, 'sales', 'S1', true), (v_s2, 'sales', 'S2', true);
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'bebeplay', 'ถามค้าง 1', '0899999961', '0899999961', v_s1, v_s1, now(), 'following') returning id into v_l1;
  insert into dsales.dsales_leads (source, brand, name, phone, phone_normalized, owner_id, claimed_by, claimed_at, status)
    values ('self', 'bebeplay', 'ถามค้าง 2', '0899999962', '0899999962', v_s2, v_s2, now(), 'following') returning id into v_l2;
  assert not has_table_privilege('authenticated', 'dsales.dsales_ai_questions', 'select'), 'table is internal';
  assert not has_function_privilege('anon', 'dsales.dsales_ai_questions_list(uuid, text)', 'execute'), 'anon cannot list';
  assert not has_function_privilege('anon', 'dsales.dsales_ai_question_put(uuid, text, text)', 'execute'), 'anon cannot put';

  perform set_config('request.jwt.claims', json_build_object('sub', v_s1, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- เซลล์ 1: ลีดของตัวเองได้ ของคนอื่นไม่ได้ · คำถามว่าง = invalid_input
  v_q1 := (dsales.dsales_ai_question_put(v_l1, '  น้ำหนักตัวเครื่อง   เท่าไร ', 'ลูกค้า: ตัวเครื่องหนักเท่าไรคะ') ->> 'id')::uuid;
  v_ok := false; begin perform dsales.dsales_ai_question_put(v_l2, 'x', null); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot put on another rep''s lead';
  v_ok := false; begin perform dsales.dsales_ai_question_put(v_l1, '   ', null); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'empty question rejected';
  -- ถามซ้ำบนลีดเดิม = แถวเดิม (1 คำถามเปิดต่อลีด) คำถามใหม่ทับ quote เดิมคงไว้เมื่อไม่ส่ง
  assert (dsales.dsales_ai_question_put(v_l1, 'น้ำหนักตัวเครื่องรุ่น A เท่าไร', null) ->> 'id')::uuid = v_q1, 'same open row';
  res := dsales.dsales_ai_questions_list();
  assert (res ->> 'open')::int = 1 and jsonb_array_length(res -> 'rows') = 1, 'rep sees own only: ' || res::text;
  assert res #>> '{rows,0,question}' = 'น้ำหนักตัวเครื่องรุ่น A เท่าไร' and res #>> '{rows,0,quote}' = 'ลูกค้า: ตัวเครื่องหนักเท่าไรคะ', 'row content';
  assert res #>> '{rows,0,name}' = 'ถามค้าง 1' and res #>> '{rows,0,ownerName}' = 'S1' and res #>> '{rows,0,status}' = 'open', 'row lead';
  v_ok := false; begin perform dsales.dsales_ai_questions_list(v_s2); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot view as another rep';
  v_ok := false; begin perform dsales.dsales_ai_questions_list(null, 'dismissed'); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'status must be open/answered';
  assert dsales.dsales_ai_draft_answers(v_l1) = '[]'::jsonb, 'no answers yet';

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_s2, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_q2 := (dsales.dsales_ai_question_put(v_l2, 'มีสีเทาไหม', null) ->> 'id')::uuid;
  v_ok := false; begin perform dsales.dsales_ai_question_answer(v_q1, '4.2 กก.'); exception when others then v_ok := sqlerrm = 'forbidden'; end;
  assert v_ok, 'rep cannot answer another rep''s question';
  v_ok := false; begin perform dsales.dsales_ai_question_answer(v_q2, '  '); exception when others then v_ok := sqlerrm = 'invalid_input'; end;
  assert v_ok, 'empty answer rejected';
  perform dsales.dsales_ai_question_answer(v_q2, null, true);
  assert (dsales.dsales_ai_questions_list() ->> 'open')::int = 0, 'dismissed leaves the list';
  assert dsales.dsales_ai_draft_answers(v_l2) = '[]'::jsonb, 'dismissed is not an answer';

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- หัวหน้า: เห็นทุกลีด, p_as = ของเซลล์คนนั้น, ตอบแทนได้
  res := dsales.dsales_ai_questions_list();
  assert exists (select 1 from jsonb_array_elements(res -> 'rows') r where (r ->> 'id')::uuid = v_q1), 'admin sees all';
  assert (dsales.dsales_ai_questions_list(v_s1) ->> 'open')::int = 1 and (dsales.dsales_ai_questions_list(v_s2) ->> 'open')::int = 0, 'admin view as';
  perform dsales.dsales_ai_question_answer(v_q1, ' 4.2 กก. ');
  v_ok := false; begin perform dsales.dsales_ai_question_answer(v_q1, 'อีกครั้ง'); exception when others then v_ok := sqlerrm = 'invalid_state'; end;
  assert v_ok, 'cannot answer twice';
  res := dsales.dsales_ai_questions_list(v_s1, 'answered');
  assert res #>> '{rows,0,answer}' = '4.2 กก.' and res #>> '{rows,0,answeredBy}' is not null and (res ->> 'open')::int = 0, 'answered list: ' || res::text;
  res := dsales.dsales_ai_draft_answers(v_l1);
  assert jsonb_array_length(res) = 1 and res #>> '{0,answer}' = '4.2 กก.' and res #>> '{0,question}' = 'น้ำหนักตัวเครื่องรุ่น A เท่าไร', 'answers for AI: ' || res::text;
  -- ตอบแล้ว AI ถามเรื่องใหม่ได้ = แถวใหม่
  assert (dsales.dsales_ai_question_put(v_l1, 'รับประกันกี่ปี', null) ->> 'id')::uuid <> v_q1, 'new open row after answered';
  reset role;
end $$;
rollback;
