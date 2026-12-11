-- 회장님 지시 이행 — 로그인 없이 쓰기
-- directives.sql 을 실행한 뒤 이 파일을 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 읽기: 누구나 (사이트 주소를 아는 사람)
-- 쓰기: 아래 dir_* 함수로만. 로그인 대신 「내 이름」(p_actor)을 받아 기록합니다.
-- 관리(운영 규칙·책임자·수집 열쇠·지시 지우기): 관리 열쇠(p_key)가 있어야 합니다.

-- 1) 바뀐 열 ------------------------------------------------------------------------
alter table public.directives add column if not exists created_name text
  check (created_name is null or char_length(created_name) <= 40);
-- 책임자는 메일 대신 이름으로도 적을 수 있습니다
alter table public.dir_leads drop constraint if exists dir_leads_email_check;
alter table public.dir_leads drop constraint if exists dir_leads_who_check;
alter table public.dir_leads add constraint dir_leads_who_check check (char_length(btrim(email)) between 1 and 80);

-- 2) 관리 열쇠 (해시만 보관) ------------------------------------------------------------
create table if not exists public.dir_admin_keys (
  key_hash text primary key,
  created_at timestamptz not null default now()
);
alter table public.dir_admin_keys enable row level security;
revoke all on public.dir_admin_keys from anon, authenticated;

create or replace function public.dir_admin_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_key, '') <> '' and exists (select 1 from public.dir_admin_keys k where k.key_hash = public.key_hash(p_key));
$$;

-- 3) 읽기: 누구나 ------------------------------------------------------------------------
grant select on public.dir_leads, public.dir_rules, public.directives, public.dir_assignments,
  public.dir_nudges, public.dir_intake to anon, authenticated;
drop policy if exists dir_leads_read on public.dir_leads;
create policy dir_leads_read on public.dir_leads for select to anon, authenticated using (true);
drop policy if exists dir_rules_read on public.dir_rules;
create policy dir_rules_read on public.dir_rules for select to anon, authenticated using (true);
drop policy if exists directives_read on public.directives;
create policy directives_read on public.directives for select to anon, authenticated using (true);
drop policy if exists dir_assign_read on public.dir_assignments;
create policy dir_assign_read on public.dir_assignments for select to anon, authenticated using (true);
drop policy if exists dir_nudges_read on public.dir_nudges;
create policy dir_nudges_read on public.dir_nudges for select to anon, authenticated using (true);
drop policy if exists dir_intake_read on public.dir_intake;
create policy dir_intake_read on public.dir_intake for select to anon, authenticated using (true);

-- 4) 로그인용 옛 함수 지우기 -----------------------------------------------------------------
drop function if exists public.dir_save(jsonb);
drop function if exists public.dir_delete(uuid);
drop function if exists public.dir_report(uuid, text, text);
drop function if exists public.dir_confirm(uuid, boolean, text);
drop function if exists public.dir_reopen(uuid);
drop function if exists public.dir_extend(uuid, date, text);
drop function if exists public.dir_extend_decide(uuid, boolean);
drop function if exists public.dir_block(uuid, text);
drop function if exists public.dir_nudge(uuid);
drop function if exists public.dir_intake_reject(uuid);
drop function if exists public.dir_token_new(text);
drop function if exists public.dir_token_clear();
drop function if exists public.dir_set_rules(jsonb);
drop function if exists public.dir_lead_set(text, text, text, boolean);
drop function if exists public.dir_assignment_for(uuid);
drop function if exists public.is_lead(text);

-- 5) 함수 ---------------------------------------------------------------------------------
-- 누가 했는지 (이름 필수)
create or replace function public.dir_actor(p text) returns text
language plpgsql immutable set search_path = public as $$
declare v text := nullif(btrim(coalesce(p, '')), '');
begin
  if v is null then raise exception '먼저 오른쪽 위에서 내 이름을 정해 주세요.'; end if;
  return left(v, 40);
end $$;

create or replace function public.dir_row(p_id uuid) returns public.dir_assignments
language plpgsql stable security definer set search_path = public as $$
declare r public.dir_assignments;
begin
  select * into r from public.dir_assignments a where a.id = p_id;
  if r.id is null then raise exception '담당을 찾지 못했습니다.'; end if;
  return r;
end $$;

-- 지시 등록·수정 (담당까지 한 번에)
-- p: {id?, actor, title, body, kind, source, source_url, issued_by, issued_on, intake_id?,
--     assignments: [{id?, team, assignee_name, assignee_email, due_on, criteria}]}
create or replace function public.dir_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.dir_actor(p ->> 'actor');
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_intake uuid := nullif(p ->> 'intake_id', '')::uuid;
  a jsonb;
  v_aid uuid;
  v_due date;
  v_keep uuid[] := '{}';
begin
  if nullif(btrim(coalesce(p ->> 'title', '')), '') is null then raise exception '지시 내용을 적어 주세요.'; end if;
  if jsonb_typeof(coalesce(p -> 'assignments', '[]'::jsonb)) <> 'array' then raise exception '담당 목록이 올바르지 않습니다.'; end if;
  if jsonb_array_length(coalesce(p -> 'assignments', '[]'::jsonb)) > 30 then raise exception '담당은 30줄까지 넣을 수 있습니다.'; end if;

  if v_id is null then
    insert into public.directives (title, body, kind, source, source_url, issued_by, issued_on, created_by, created_name)
    values (btrim(p ->> 'title'), nullif(btrim(coalesce(p ->> 'body', '')), ''), coalesce(nullif(p ->> 'kind', ''), 'chairman'),
            coalesce(nullif(p ->> 'source', ''), 'direct'), nullif(btrim(coalesce(p ->> 'source_url', '')), ''),
            nullif(btrim(coalesce(p ->> 'issued_by', '')), ''),
            coalesce(nullif(p ->> 'issued_on', '')::date, public.kst_today()), null, v_actor)
    returning id into v_id;
  else
    update public.directives set title = btrim(p ->> 'title'), body = nullif(btrim(coalesce(p ->> 'body', '')), ''),
      kind = coalesce(nullif(p ->> 'kind', ''), kind), source = coalesce(nullif(p ->> 'source', ''), source),
      source_url = nullif(btrim(coalesce(p ->> 'source_url', '')), ''),
      issued_by = nullif(btrim(coalesce(p ->> 'issued_by', '')), ''),
      issued_on = coalesce(nullif(p ->> 'issued_on', '')::date, issued_on)
    where id = v_id;
    if not found then raise exception '지시를 찾지 못했습니다.'; end if;
  end if;

  for a in select * from jsonb_array_elements(coalesce(p -> 'assignments', '[]'::jsonb)) loop
    v_aid := nullif(a ->> 'id', '')::uuid;
    v_due := nullif(a ->> 'due_on', '')::date;
    if v_aid is not null and exists (select 1 from public.dir_assignments x where x.id = v_aid and x.directive_id = v_id) then
      update public.dir_assignments set team = btrim(a ->> 'team'),
        assignee_name = nullif(btrim(coalesce(a ->> 'assignee_name', '')), ''),
        assignee_email = lower(nullif(btrim(coalesce(a ->> 'assignee_email', '')), '')),
        ext_count = ext_count + case when due_on is not null and v_due is distinct from due_on then 1 else 0 end,
        first_due = coalesce(first_due, v_due),
        due_on = v_due,
        criteria = nullif(btrim(coalesce(a ->> 'criteria', '')), '')
      where id = v_aid;
    else
      insert into public.dir_assignments (directive_id, team, assignee_name, assignee_email, due_on, first_due, criteria)
      values (v_id, btrim(a ->> 'team'), nullif(btrim(coalesce(a ->> 'assignee_name', '')), ''),
              lower(nullif(btrim(coalesce(a ->> 'assignee_email', '')), '')), v_due, v_due,
              nullif(btrim(coalesce(a ->> 'criteria', '')), ''))
      returning id into v_aid;
    end if;
    v_keep := v_keep || v_aid;
  end loop;
  delete from public.dir_assignments x where x.directive_id = v_id and not (x.id = any (v_keep));

  if v_intake is not null then
    update public.dir_intake set status = 'approved', directive_id = v_id, decided_by = v_actor, decided_at = now()
    where id = v_intake and status = 'pending';
  end if;
  return v_id;
end $$;

-- 지시 지우기: 관리 열쇠
create or replace function public.dir_delete(p_id uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dir_admin_ok(p_key) then raise exception '지시 지우기는 관리 열쇠가 있어야 합니다.'; end if;
  delete from public.directives where id = p_id;
end $$;

-- 완료 보고 (확인이 필요 없게 정했으면 바로 완료)
create or replace function public.dir_report(p_id uuid, p_url text, p_note text, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id); v_confirm boolean;
begin
  if r.status = 'done' then raise exception '이미 완료된 일입니다.'; end if;
  if nullif(btrim(coalesce(p_url, '')), '') is null and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception '산출물 링크나 결과 한 줄 중 하나는 적어 주세요.';
  end if;
  select confirm_required into v_confirm from public.dir_rules where id = 1;
  v_confirm := coalesce(v_confirm, true);
  update public.dir_assignments set
    status = case when v_confirm then 'reported' else 'done' end,
    report_url = nullif(btrim(coalesce(p_url, '')), ''),
    report_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000),
    reported_at = now(), blocked = null, reject_note = null,
    done_at = case when v_confirm then null else now() end,
    confirmed_by = case when v_confirm then null else v_actor end
  where id = p_id;
end $$;

-- 완료 확인 또는 보완 요청
create or replace function public.dir_confirm(p_id uuid, p_ok boolean, p_note text, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  if r.status <> 'reported' then raise exception '완료 보고가 올라온 일만 확인할 수 있습니다.'; end if;
  if p_ok then
    update public.dir_assignments set status = 'done', done_at = now(), confirmed_by = v_actor, reject_note = null where id = p_id;
  else
    update public.dir_assignments set status = 'open', reported_at = null,
      reject_note = left(coalesce(nullif(btrim(coalesce(p_note, '')), ''), '보완이 필요합니다.') || ' (' || v_actor || ')', 500)
    where id = p_id;
  end if;
end $$;

-- 완료 되돌리기
create or replace function public.dir_reopen(p_id uuid, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  update public.dir_assignments set status = 'open', reported_at = null, done_at = null, confirmed_by = null where id = r.id;
end $$;

-- 연장 요청 (승인하면 기한이 바뀝니다)
create or replace function public.dir_extend(p_id uuid, p_due date, p_reason text, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  if r.status = 'done' then raise exception '이미 완료된 일입니다.'; end if;
  if p_due is null or p_due < public.kst_today() then raise exception '새 기한은 오늘이나 그 뒤로 정해 주세요.'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception '연장 사유를 적어 주세요.'; end if;
  update public.dir_assignments set ext_due = p_due, ext_reason = left(btrim(p_reason) || ' (' || v_actor || ')', 500) where id = p_id;
end $$;

-- 연장 승인·거절
create or replace function public.dir_extend_decide(p_id uuid, p_ok boolean, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  if r.ext_due is null then raise exception '연장 요청이 없습니다.'; end if;
  if p_ok then
    update public.dir_assignments set due_on = ext_due, first_due = coalesce(first_due, due_on),
      ext_count = ext_count + 1, ext_due = null where id = p_id;
  else
    update public.dir_assignments set ext_due = null where id = p_id;
  end if;
end $$;

-- 막힘 알리기 (비우면 풀림)
create or replace function public.dir_block(p_id uuid, p_reason text, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  update public.dir_assignments set blocked = nullif(left(btrim(coalesce(p_reason, '')), 500), '') where id = r.id;
end $$;

-- 독려: 같은 사람이 같은 일에 하루 한 번
create or replace function public.dir_nudge(p_id uuid, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor); r public.dir_assignments := public.dir_row(p_id);
begin
  if r.status = 'done' then raise exception '이미 완료된 일입니다.'; end if;
  if exists (select 1 from public.dir_nudges n where n.assignment_id = p_id and n.by_email = v_actor
             and (n.created_at at time zone 'Asia/Seoul')::date = public.kst_today()) then
    raise exception '오늘 이미 독려했습니다.';
  end if;
  insert into public.dir_nudges (assignment_id, by_email) values (p_id, v_actor);
  update public.dir_assignments set nudge_count = nudge_count + 1, last_nudged_at = now() where id = p_id;
end $$;

-- 수집 후보 거절
create or replace function public.dir_intake_reject(p_id uuid, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor);
begin
  update public.dir_intake set status = 'rejected', decided_by = v_actor, decided_at = now() where id = p_id and status = 'pending';
end $$;

-- 관리 열쇠 확인
create or replace function public.dir_admin_check(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.dir_admin_ok(p_key);
$$;

-- 관리: 수집 열쇠
create or replace function public.dir_token_new(p_key text, p_label text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.dir_admin_ok(p_key) then raise exception '관리 열쇠가 맞지 않습니다.'; end if;
  insert into public.dir_intake_tokens (key_hash, label) values (public.key_hash(v), nullif(left(btrim(coalesce(p_label, '')), 60), ''));
  return v;
end $$;

create or replace function public.dir_token_clear(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dir_admin_ok(p_key) then raise exception '관리 열쇠가 맞지 않습니다.'; end if;
  delete from public.dir_intake_tokens where true;
end $$;

-- 관리: 운영 규칙
create or replace function public.dir_set_rules(p_key text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dir_admin_ok(p_key) then raise exception '관리 열쇠가 맞지 않습니다.'; end if;
  update public.dir_rules set
    warn_days = coalesce((p ->> 'warn_days')::int, warn_days),
    dept_days = coalesce((p ->> 'dept_days')::int, dept_days),
    boss_days = coalesce((p ->> 'boss_days')::int, boss_days),
    company_days = coalesce((p ->> 'company_days')::int, company_days),
    w_ontime = coalesce((p ->> 'w_ontime')::int, w_ontime),
    w_done = coalesce((p ->> 'w_done')::int, w_done),
    w_late = coalesce((p ->> 'w_late')::int, w_late),
    chairman_weight = coalesce((p ->> 'chairman_weight')::int, chairman_weight),
    score_weeks = coalesce((p ->> 'score_weeks')::int, score_weeks),
    min_sample = coalesce((p ->> 'min_sample')::int, min_sample),
    confirm_required = coalesce((p ->> 'confirm_required')::boolean, confirm_required),
    updated_at = now()
  where id = 1;
  if exists (select 1 from public.dir_rules where id = 1 and w_ontime + w_done + w_late <> 100) then
    raise exception '점수 세 칸의 합은 100이어야 합니다.';
  end if;
end $$;

-- 관리: 부서 책임자 (이름이나 메일)
create or replace function public.dir_lead_set(p_key text, p_who text, p_team text, p_role text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dir_admin_ok(p_key) then raise exception '관리 열쇠가 맞지 않습니다.'; end if;
  if p_on then
    insert into public.dir_leads (email, team, role)
    values (btrim(p_who), p_team, coalesce(nullif(btrim(coalesce(p_role, '')), ''), '부본부장'))
    on conflict (email, team) do update set role = excluded.role;
  else
    delete from public.dir_leads where email = btrim(p_who) and team = p_team;
  end if;
end $$;

-- 6) 실행 권한: 누구나 (함수 안에서 이름·관리 열쇠를 확인합니다) ----------------------------------
revoke execute on function public.dir_admin_ok(text), public.dir_row(uuid) from public, anon, authenticated;
grant execute on function public.dir_actor(text), public.dir_save(jsonb), public.dir_delete(uuid, text),
  public.dir_report(uuid, text, text, text), public.dir_confirm(uuid, boolean, text, text), public.dir_reopen(uuid, text),
  public.dir_extend(uuid, date, text, text), public.dir_extend_decide(uuid, boolean, text), public.dir_block(uuid, text, text),
  public.dir_nudge(uuid, text), public.dir_intake_reject(uuid, text), public.dir_admin_check(text),
  public.dir_token_new(text, text), public.dir_token_clear(text), public.dir_set_rules(text, jsonb),
  public.dir_lead_set(text, text, text, text, boolean), public.kst_today() to anon, authenticated;

-- 7) 첫 관리 열쇠 만들기 (SQL Editor 에서 직접, 값은 바꿔서)
--   insert into public.dir_admin_keys (key_hash) values (public.key_hash('여기에-긴-비밀-문자열'));
