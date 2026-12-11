-- 회장님 지시 이행 자동관리 — Supabase 스키마
-- schema.sql 을 먼저 실행한 뒤, 이 파일을 SQL Editor 에 통째로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.
-- ※ 지금은 로그인 없이 씁니다: 이 파일 다음에 directives_open.sql 을 꼭 실행하세요(아래 로그인용 함수를 바꿉니다).
--
-- 읽기: 회사 계정으로 로그인한 구성원(is_member)만. 로그인하지 않으면 아무것도 보이지 않습니다.
-- 쓰기: 표에 직접 쓰지 않고 아래 dir_* 함수로만 합니다. 함수가 권한을 확인합니다.
--   관리자(admins)        : 모든 부서의 지시를 배정·확인·독려, 운영 규칙·책임자 관리
--   부서 책임자(dir_leads) : 맡은 부서의 지시를 배정·확인·독려
--   담당자(assignee_email) : 내 일의 완료 보고·연장 요청·막힘 알림
--   구성원                 : 나에게 맡긴 개별 업무 등록

-- 0) 공통 ---------------------------------------------------------------------
create or replace function public.my_email() returns text
language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.kst_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Seoul')::date;
$$;

-- 1) 부서 책임자(부본부장·팀장) ------------------------------------------------
create table if not exists public.dir_leads (
  email text not null check (email ~* '^[^@\s]+@[^@\s]+$'),
  team text not null references public.teams (name) on update cascade on delete cascade,
  role text not null default '부본부장' check (char_length(role) between 1 and 20),
  primary key (email, team)
);

create or replace function public.is_lead(p_team text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.dir_leads l where lower(l.email) = public.my_email() and l.team = p_team
  );
$$;

-- 2) 운영 규칙 (한 줄) ----------------------------------------------------------
create table if not exists public.dir_rules (
  id int primary key default 1 check (id = 1),
  warn_days int not null default 2 check (warn_days between 0 and 30),       -- 기한 며칠 전부터 「임박」
  dept_days int not null default 3 check (dept_days between 1 and 60),       -- 기한 후 며칠이면 부서 지연 명단
  boss_days int not null default 7 check (boss_days between 1 and 90),       -- 기한 후 며칠이면 본부장 주간 보고
  company_days int not null default 14 check (company_days between 1 and 180), -- 기한 후 며칠이면 전사 장기 지연
  w_ontime int not null default 60 check (w_ontime between 0 and 100),       -- 점수: 기한 내 완료율
  w_done int not null default 20 check (w_done between 0 and 100),           -- 점수: 완료율
  w_late int not null default 20 check (w_late between 0 and 100),           -- 점수: 지연 일수
  chairman_weight int not null default 2 check (chairman_weight between 1 and 5), -- 회장님 지시 무게
  score_weeks int not null default 4 check (score_weeks between 1 and 26),   -- 점수 계산 기간(주)
  min_sample int not null default 3 check (min_sample between 1 and 20),     -- 이 건수 미만이면 「표본 적음」
  confirm_required boolean not null default true,                            -- 완료 보고 뒤 책임자 확인이 필요한지
  updated_at timestamptz not null default now()
);
insert into public.dir_rules (id) values (1) on conflict (id) do nothing;

-- 3) 지시 -----------------------------------------------------------------------
create table if not exists public.directives (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  body text check (body is null or char_length(body) <= 4000),
  kind text not null default 'chairman' check (kind in ('chairman', 'task')),  -- 회장님 지시 / 개별 업무
  source text not null default 'direct' check (source in ('direct', 'senstalk_task', 'minutes', 'chairman_talk')),
  source_url text check (source_url is null or source_url ~* '^https://'),
  issued_by text check (issued_by is null or char_length(issued_by) <= 40),
  issued_on date not null default public.kst_today(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists directives_issued_idx on public.directives (issued_on desc);

-- 4) 담당 (지시 하나에 여러 부서·사람) ------------------------------------------
create table if not exists public.dir_assignments (
  id uuid primary key default gen_random_uuid(),
  directive_id uuid not null references public.directives (id) on delete cascade,
  team text not null references public.teams (name) on update cascade on delete restrict,
  assignee_name text check (assignee_name is null or char_length(assignee_name) between 1 and 40),
  assignee_email text check (assignee_email is null or assignee_email ~* '^[^@\s]+@[^@\s]+$'),
  due_on date,
  first_due date,                       -- 처음 정한 기한 (연장 기록용)
  criteria text check (criteria is null or char_length(criteria) <= 500),   -- 완료 기준
  status text not null default 'open' check (status in ('open', 'reported', 'done')),
  blocked text check (blocked is null or char_length(blocked) <= 500),      -- 막힌 이유 (비면 막히지 않음)
  report_url text check (report_url is null or report_url ~* '^https://'),
  report_note text check (report_note is null or char_length(report_note) <= 1000),
  reported_at timestamptz,              -- 완료 보고한 때 (기한 안에 끝냈는지는 이 날짜로 봅니다)
  done_at timestamptz,                  -- 책임자가 확인한 때
  confirmed_by text,
  reject_note text check (reject_note is null or char_length(reject_note) <= 500),
  ext_count int not null default 0,
  ext_due date,                         -- 연장 요청한 새 기한
  ext_reason text check (ext_reason is null or char_length(ext_reason) <= 500),
  nudge_count int not null default 0,
  last_nudged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dir_assign_directive_idx on public.dir_assignments (directive_id);
create index if not exists dir_assign_team_idx on public.dir_assignments (team);
create index if not exists dir_assign_email_idx on public.dir_assignments (lower(assignee_email));

drop trigger if exists directives_touch on public.directives;
create trigger directives_touch before update on public.directives
for each row execute function public.touch_updated_at();
drop trigger if exists dir_assign_touch on public.dir_assignments;
create trigger dir_assign_touch before update on public.dir_assignments
for each row execute function public.touch_updated_at();

-- 5) 독려 기록 --------------------------------------------------------------------
create table if not exists public.dir_nudges (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.dir_assignments (id) on delete cascade,
  by_email text not null,
  created_at timestamptz not null default now()
);
create index if not exists dir_nudges_assign_idx on public.dir_nudges (assignment_id);

-- 6) 자동 수집 후보 (확인 대기) ----------------------------------------------------
create table if not exists public.dir_intake (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('senstalk_task', 'minutes', 'chairman_talk', 'direct')),
  source_ref text check (source_ref is null or char_length(source_ref) <= 200),  -- 출처 안의 고유 번호 (중복 방지)
  source_url text check (source_url is null or source_url ~* '^https://'),
  excerpt text check (excerpt is null or char_length(excerpt) <= 2000),          -- 지시 문장 (원문 전체는 저장하지 않음)
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'chairman' check (kind in ('chairman', 'task')),
  issued_by text check (issued_by is null or char_length(issued_by) <= 40),
  issued_on date,
  team text references public.teams (name) on update cascade on delete set null,
  assignee_name text check (assignee_name is null or char_length(assignee_name) <= 40),
  assignee_email text check (assignee_email is null or assignee_email ~* '^[^@\s]+@[^@\s]+$'),
  due_on date,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  directive_id uuid references public.directives (id) on delete set null,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists dir_intake_ref_uq on public.dir_intake (source, source_ref) where source_ref is not null;

-- 수집 프로그램이 쓰는 열쇠 (해시만 보관)
create table if not exists public.dir_intake_tokens (
  key_hash text primary key,
  label text check (label is null or char_length(label) <= 60),
  created_at timestamptz not null default now()
);

-- 7) 권한(RLS) — 읽기는 구성원만, 쓰기는 함수로만 -------------------------------------
alter table public.dir_leads enable row level security;
alter table public.dir_rules enable row level security;
alter table public.directives enable row level security;
alter table public.dir_assignments enable row level security;
alter table public.dir_nudges enable row level security;
alter table public.dir_intake enable row level security;
alter table public.dir_intake_tokens enable row level security;

revoke all on public.dir_leads, public.dir_rules, public.directives, public.dir_assignments,
  public.dir_nudges, public.dir_intake, public.dir_intake_tokens from anon, authenticated;
grant select on public.dir_leads, public.dir_rules, public.directives, public.dir_assignments,
  public.dir_nudges, public.dir_intake to authenticated;

drop policy if exists dir_leads_read on public.dir_leads;
create policy dir_leads_read on public.dir_leads for select to authenticated using (public.is_member());
drop policy if exists dir_rules_read on public.dir_rules;
create policy dir_rules_read on public.dir_rules for select to authenticated using (public.is_member());
drop policy if exists directives_read on public.directives;
create policy directives_read on public.directives for select to authenticated using (public.is_member());
drop policy if exists dir_assign_read on public.dir_assignments;
create policy dir_assign_read on public.dir_assignments for select to authenticated using (public.is_member());
drop policy if exists dir_nudges_read on public.dir_nudges;
create policy dir_nudges_read on public.dir_nudges for select to authenticated using (public.is_member());
drop policy if exists dir_intake_read on public.dir_intake;
create policy dir_intake_read on public.dir_intake for select to authenticated using (public.is_member());

-- 8) 함수 -------------------------------------------------------------------------
-- 담당 한 줄을 읽고, 부르는 사람이 그 줄의 담당자인지·책임자인지 알려 줍니다.
create or replace function public.dir_assignment_for(p_id uuid, out r public.dir_assignments, out is_assignee boolean, out is_lead boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception '회사 계정으로 로그인해 주세요.'; end if;
  select * into r from public.dir_assignments a where a.id = p_id;
  if r.id is null then raise exception '담당을 찾지 못했습니다.'; end if;
  is_assignee := r.assignee_email is not null and lower(r.assignee_email) = public.my_email();
  is_lead := public.is_lead(r.team);
end $$;

-- 지시 등록·수정: 담당 목록까지 한 번에.
-- p: {id?, title, body, kind, source, source_url, issued_by, issued_on, intake_id?,
--     assignments: [{id?, team, assignee_name, assignee_email, due_on, criteria}]}
create or replace function public.dir_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'chairman');
  v_old public.directives;
  a jsonb;
  v_aid uuid;
  v_team text;
  v_email text;
  v_keep uuid[] := '{}';
  v_intake uuid := nullif(p ->> 'intake_id', '')::uuid;
begin
  if not public.is_member() then raise exception '회사 계정으로 로그인해 주세요.'; end if;
  if jsonb_typeof(coalesce(p -> 'assignments', '[]'::jsonb)) <> 'array' then raise exception '담당 목록이 올바르지 않습니다.'; end if;
  if jsonb_array_length(coalesce(p -> 'assignments', '[]'::jsonb)) > 30 then raise exception '담당은 30줄까지 넣을 수 있습니다.'; end if;

  -- 담당마다 권한 확인: 회장님 지시는 그 부서 책임자만, 개별 업무는 책임자 또는 나에게 맡길 때만
  for a in select * from jsonb_array_elements(coalesce(p -> 'assignments', '[]'::jsonb)) loop
    v_team := btrim(a ->> 'team');
    v_email := lower(nullif(btrim(coalesce(a ->> 'assignee_email', '')), ''));
    if not public.is_lead(v_team) and not (v_kind = 'task' and v_email = public.my_email()) then
      raise exception '%의 지시는 그 부서 책임자만 배정할 수 있습니다. 개별 업무는 나에게 맡길 때만 직접 올릴 수 있습니다.', v_team;
    end if;
  end loop;

  if v_id is null then
    insert into public.directives (title, body, kind, source, source_url, issued_by, issued_on, created_by, created_email)
    values (btrim(p ->> 'title'), nullif(btrim(coalesce(p ->> 'body', '')), ''), v_kind,
            coalesce(nullif(p ->> 'source', ''), 'direct'), nullif(btrim(coalesce(p ->> 'source_url', '')), ''),
            nullif(btrim(coalesce(p ->> 'issued_by', '')), ''),
            coalesce(nullif(p ->> 'issued_on', '')::date, public.kst_today()), auth.uid(), public.my_email())
    returning id into v_id;
  else
    select * into v_old from public.directives d where d.id = v_id;
    if v_old.id is null then raise exception '지시를 찾지 못했습니다.'; end if;
    if not (public.is_admin() or lower(coalesce(v_old.created_email, '')) = public.my_email()
            or exists (select 1 from public.dir_assignments x where x.directive_id = v_id and public.is_lead(x.team))) then
      raise exception '이 지시를 고칠 권한이 없습니다.';
    end if;
    update public.directives set title = btrim(p ->> 'title'), body = nullif(btrim(coalesce(p ->> 'body', '')), ''),
      kind = v_kind, source = coalesce(nullif(p ->> 'source', ''), source),
      source_url = nullif(btrim(coalesce(p ->> 'source_url', '')), ''),
      issued_by = nullif(btrim(coalesce(p ->> 'issued_by', '')), ''),
      issued_on = coalesce(nullif(p ->> 'issued_on', '')::date, issued_on)
    where id = v_id;
  end if;

  for a in select * from jsonb_array_elements(coalesce(p -> 'assignments', '[]'::jsonb)) loop
    v_aid := nullif(a ->> 'id', '')::uuid;
    if v_aid is not null and exists (select 1 from public.dir_assignments x where x.id = v_aid and x.directive_id = v_id) then
      update public.dir_assignments set team = btrim(a ->> 'team'),
        assignee_name = nullif(btrim(coalesce(a ->> 'assignee_name', '')), ''),
        assignee_email = lower(nullif(btrim(coalesce(a ->> 'assignee_email', '')), '')),
        due_on = nullif(a ->> 'due_on', '')::date,
        first_due = coalesce(first_due, nullif(a ->> 'due_on', '')::date),
        criteria = nullif(btrim(coalesce(a ->> 'criteria', '')), '')
      where id = v_aid;
    else
      insert into public.dir_assignments (directive_id, team, assignee_name, assignee_email, due_on, first_due, criteria)
      values (v_id, btrim(a ->> 'team'), nullif(btrim(coalesce(a ->> 'assignee_name', '')), ''),
              lower(nullif(btrim(coalesce(a ->> 'assignee_email', '')), '')),
              nullif(a ->> 'due_on', '')::date, nullif(a ->> 'due_on', '')::date,
              nullif(btrim(coalesce(a ->> 'criteria', '')), ''))
      returning id into v_aid;
    end if;
    v_keep := v_keep || v_aid;
  end loop;
  -- 목록에서 빠진 담당은 지웁니다 (내 권한이 닿는 부서만)
  delete from public.dir_assignments x where x.directive_id = v_id and not (x.id = any (v_keep)) and public.is_lead(x.team);

  if v_intake is not null then
    update public.dir_intake set status = 'approved', directive_id = v_id, decided_by = public.my_email(), decided_at = now()
    where id = v_intake and status = 'pending';
  end if;
  return v_id;
end $$;

-- 지시 지우기: 등록한 사람 또는 관리자
create or replace function public.dir_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.directives;
begin
  if not public.is_member() then raise exception '회사 계정으로 로그인해 주세요.'; end if;
  select * into v from public.directives d where d.id = p_id;
  if v.id is null then raise exception '지시를 찾지 못했습니다.'; end if;
  if not (public.is_admin() or lower(coalesce(v.created_email, '')) = public.my_email()) then
    raise exception '지시를 등록한 사람이나 관리자만 지울 수 있습니다.';
  end if;
  delete from public.directives where id = p_id;
end $$;

-- 완료 보고: 담당자 또는 책임자. 확인이 필요 없게 정했으면 바로 완료.
create or replace function public.dir_report(p_id uuid, p_url text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare x record; v_confirm boolean;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not (x.is_assignee or x.is_lead) then raise exception '담당자나 부서 책임자만 완료 보고를 할 수 있습니다.'; end if;
  if (x.r).status = 'done' then raise exception '이미 완료된 일입니다.'; end if;
  if nullif(btrim(coalesce(p_url, '')), '') is null and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception '산출물 링크나 결과 한 줄 중 하나는 적어 주세요.';
  end if;
  select confirm_required into v_confirm from public.dir_rules where id = 1;
  update public.dir_assignments set
    status = case when coalesce(v_confirm, true) and not x.is_lead then 'reported' else 'done' end,
    report_url = nullif(btrim(coalesce(p_url, '')), ''), report_note = nullif(btrim(coalesce(p_note, '')), ''),
    reported_at = now(), blocked = null, reject_note = null,
    done_at = case when coalesce(v_confirm, true) and not x.is_lead then null else now() end,
    confirmed_by = case when coalesce(v_confirm, true) and not x.is_lead then null else public.my_email() end
  where id = p_id;
end $$;

-- 완료 확인 또는 반려: 책임자
create or replace function public.dir_confirm(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not x.is_lead then raise exception '부서 책임자만 완료를 확인할 수 있습니다.'; end if;
  if (x.r).status <> 'reported' then raise exception '완료 보고가 올라온 일만 확인할 수 있습니다.'; end if;
  if p_ok then
    update public.dir_assignments set status = 'done', done_at = now(), confirmed_by = public.my_email(), reject_note = null where id = p_id;
  else
    update public.dir_assignments set status = 'open', reported_at = null,
      reject_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), '보완이 필요합니다.') where id = p_id;
  end if;
end $$;

-- 완료를 되돌리기: 책임자
create or replace function public.dir_reopen(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not x.is_lead then raise exception '부서 책임자만 되돌릴 수 있습니다.'; end if;
  update public.dir_assignments set status = 'open', reported_at = null, done_at = null, confirmed_by = null where id = p_id;
end $$;

-- 연장 요청: 담당자가 요청하면 기다리고, 책임자가 하면 바로 바뀝니다.
create or replace function public.dir_extend(p_id uuid, p_due date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not (x.is_assignee or x.is_lead) then raise exception '담당자나 부서 책임자만 기한을 바꿀 수 있습니다.'; end if;
  if p_due is null or p_due < public.kst_today() then raise exception '새 기한은 오늘이나 그 뒤로 정해 주세요.'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception '연장 사유를 적어 주세요.'; end if;
  if x.is_lead then
    update public.dir_assignments set due_on = p_due, first_due = coalesce(first_due, (x.r).due_on),
      ext_count = ext_count + case when (x.r).due_on is not null then 1 else 0 end,
      ext_due = null, ext_reason = left(btrim(p_reason), 500) where id = p_id;
  else
    update public.dir_assignments set ext_due = p_due, ext_reason = left(btrim(p_reason), 500) where id = p_id;
  end if;
end $$;

-- 연장 요청 승인·거절: 책임자
create or replace function public.dir_extend_decide(p_id uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not x.is_lead then raise exception '부서 책임자만 연장을 승인할 수 있습니다.'; end if;
  if (x.r).ext_due is null then raise exception '연장 요청이 없습니다.'; end if;
  if p_ok then
    update public.dir_assignments set due_on = ext_due, first_due = coalesce(first_due, due_on),
      ext_count = ext_count + 1, ext_due = null where id = p_id;
  else
    update public.dir_assignments set ext_due = null where id = p_id;
  end if;
end $$;

-- 막힘 알리기 (이유를 비우면 풀림): 담당자 또는 책임자
create or replace function public.dir_block(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not (x.is_assignee or x.is_lead) then raise exception '담당자나 부서 책임자만 막힘을 알릴 수 있습니다.'; end if;
  update public.dir_assignments set blocked = nullif(left(btrim(coalesce(p_reason, '')), 500), '') where id = p_id;
end $$;

-- 독려: 책임자. 하루에 한 번만 셉니다.
create or replace function public.dir_nudge(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select * into x from public.dir_assignment_for(p_id);
  if not x.is_lead then raise exception '부서 책임자만 독려할 수 있습니다.'; end if;
  if (x.r).status = 'done' then raise exception '이미 완료된 일입니다.'; end if;
  if exists (select 1 from public.dir_nudges n where n.assignment_id = p_id and n.by_email = public.my_email()
             and (n.created_at at time zone 'Asia/Seoul')::date = public.kst_today()) then
    raise exception '오늘 이미 독려했습니다.';
  end if;
  insert into public.dir_nudges (assignment_id, by_email) values (p_id, public.my_email());
  update public.dir_assignments set nudge_count = nudge_count + 1, last_nudged_at = now() where id = p_id;
end $$;

-- 확인 대기 후보 거절: 그 부서 책임자(부서가 비었으면 아무 책임자) 또는 관리자
create or replace function public.dir_intake_reject(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.dir_intake;
begin
  if not public.is_member() then raise exception '회사 계정으로 로그인해 주세요.'; end if;
  select * into v from public.dir_intake i where i.id = p_id;
  if v.id is null then raise exception '후보를 찾지 못했습니다.'; end if;
  if not (public.is_admin() or (v.team is not null and public.is_lead(v.team))
          or (v.team is null and exists (select 1 from public.dir_leads l where lower(l.email) = public.my_email()))) then
    raise exception '책임자만 후보를 거절할 수 있습니다.';
  end if;
  update public.dir_intake set status = 'rejected', decided_by = public.my_email(), decided_at = now() where id = p_id and status = 'pending';
end $$;

-- 수집 프로그램이 후보를 넣습니다 (열쇠 필요). 같은 출처·번호는 한 번만 들어갑니다.
-- p_rows: [{source, source_ref, source_url, excerpt, title, kind, issued_by, issued_on, team, assignee_name, assignee_email, due_on}]
create or replace function public.dir_intake_add(p_key text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; c int;
begin
  if not exists (select 1 from public.dir_intake_tokens t where t.key_hash = public.key_hash(p_key)) then
    raise exception '수집 열쇠가 올바르지 않습니다.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception '후보는 한 번에 200개까지 넣을 수 있습니다.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.dir_intake (source, source_ref, source_url, excerpt, title, kind, issued_by, issued_on, team,
                                   assignee_name, assignee_email, due_on)
    values (r ->> 'source', nullif(left(r ->> 'source_ref', 200), ''), nullif(r ->> 'source_url', ''),
            nullif(left(r ->> 'excerpt', 2000), ''), left(btrim(r ->> 'title'), 200),
            coalesce(nullif(r ->> 'kind', ''), 'chairman'), nullif(left(r ->> 'issued_by', 40), ''),
            nullif(r ->> 'issued_on', '')::date,
            (select name from public.teams where name = btrim(coalesce(r ->> 'team', ''))),
            nullif(left(r ->> 'assignee_name', 40), ''), lower(nullif(r ->> 'assignee_email', '')),
            nullif(r ->> 'due_on', '')::date)
    on conflict (source, source_ref) where source_ref is not null do nothing;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return n;
end $$;

-- 관리자: 수집 열쇠 새로 만들기 (원문은 이때 한 번만 보여 줍니다)
create or replace function public.dir_token_new(p_label text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.is_admin() then raise exception '관리자만 수집 열쇠를 만들 수 있습니다.'; end if;
  insert into public.dir_intake_tokens (key_hash, label) values (public.key_hash(v), nullif(left(btrim(coalesce(p_label, '')), 60), ''));
  return v;
end $$;

-- 관리자: 수집 열쇠 모두 지우기
create or replace function public.dir_token_clear() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '관리자만 수집 열쇠를 지울 수 있습니다.'; end if;
  delete from public.dir_intake_tokens where true;
end $$;

-- 관리자: 운영 규칙
create or replace function public.dir_set_rules(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '관리자만 운영 규칙을 바꿀 수 있습니다.'; end if;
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

-- 관리자: 부서 책임자 넣기·빼기
create or replace function public.dir_lead_set(p_email text, p_team text, p_role text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '관리자만 부서 책임자를 정할 수 있습니다.'; end if;
  if p_on then
    insert into public.dir_leads (email, team, role) values (lower(btrim(p_email)), p_team, coalesce(nullif(btrim(coalesce(p_role, '')), ''), '부본부장'))
    on conflict (email, team) do update set role = excluded.role;
  else
    delete from public.dir_leads where lower(email) = lower(btrim(p_email)) and team = p_team;
  end if;
end $$;

-- 함수 실행 권한: 수집 함수만 로그인 없이, 나머지는 로그인한 사람만 (안에서 다시 권한을 확인합니다)
revoke execute on function public.dir_assignment_for(uuid) from public, anon, authenticated;
revoke execute on function public.dir_save(jsonb), public.dir_delete(uuid), public.dir_report(uuid, text, text),
  public.dir_confirm(uuid, boolean, text), public.dir_reopen(uuid), public.dir_extend(uuid, date, text),
  public.dir_extend_decide(uuid, boolean), public.dir_block(uuid, text), public.dir_nudge(uuid),
  public.dir_intake_reject(uuid), public.dir_intake_add(text, jsonb), public.dir_token_new(text), public.dir_token_clear(),
  public.dir_set_rules(jsonb), public.dir_lead_set(text, text, text, boolean), public.is_lead(text) from public;
grant execute on function public.dir_save(jsonb), public.dir_delete(uuid), public.dir_report(uuid, text, text),
  public.dir_confirm(uuid, boolean, text), public.dir_reopen(uuid), public.dir_extend(uuid, date, text),
  public.dir_extend_decide(uuid, boolean), public.dir_block(uuid, text), public.dir_nudge(uuid),
  public.dir_intake_reject(uuid), public.dir_token_new(text), public.dir_token_clear(),
  public.dir_set_rules(jsonb), public.dir_lead_set(text, text, text, boolean), public.is_lead(text) to authenticated;
grant execute on function public.dir_intake_add(text, jsonb) to anon, authenticated;
-- Supabase 는 새 함수에 anon 실행 권한을 기본으로 줍니다. 로그인하지 않은 사람은 수집 함수만 부를 수 있게 막습니다.
revoke execute on function public.dir_save(jsonb), public.dir_delete(uuid), public.dir_report(uuid, text, text),
  public.dir_confirm(uuid, boolean, text), public.dir_reopen(uuid), public.dir_extend(uuid, date, text),
  public.dir_extend_decide(uuid, boolean), public.dir_block(uuid, text), public.dir_nudge(uuid),
  public.dir_intake_reject(uuid), public.dir_token_new(text), public.dir_token_clear(),
  public.dir_set_rules(jsonb), public.dir_lead_set(text, text, text, boolean), public.is_lead(text),
  public.my_email(), public.kst_today() from anon;
