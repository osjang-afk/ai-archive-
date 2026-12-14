-- 지시 이행 · 자동 관리 보강 (기획 영상 「지시가 끝까지 가는 길」 반영)
-- directives.sql → directives_open.sql 다음에 실행합니다. 여러 번 실행해도 됩니다.
--
-- 1) 시작 전에 정할 세 가지 + 센스톡 알림 규칙을 운영 규칙에 둡니다.
-- 2) 같은 지시는 하나로 묶습니다 (수집 때 같은 제목 건너뛰기 · 후보를 기존 지시에 묶기).
-- 3) 만기 하루 전부터 4시간마다 담당자에게 보낼 센스톡 개인 메시지 목록을 내어 줍니다.

-- 1) 운영 규칙 -----------------------------------------------------------------------------
alter table public.dir_rules
  add column if not exists rank_scope text not null default 'all',      -- 순위 공개: all 모두 · team 부서 순위만 · admin 관리자만
  add column if not exists task_scope text not null default 'all',      -- 개별 업무: all 센스톡 과업 전체 · direct 직접 올린 일만
  add column if not exists confirm_by text not null default 'lead',     -- 완료 확인: lead 부서 책임자 · issuer 지시한 사람
  add column if not exists dm_on boolean not null default false,        -- 센스톡 개인 메시지 독려 켜기 (연동 키 준비 후)
  add column if not exists dm_before_days int not null default 1,       -- 만기 며칠 전부터
  add column if not exists dm_every_hours int not null default 4,       -- 몇 시간마다
  add column if not exists collect_hour int not null default 7,         -- 매일 수집 시각 (한국 시각)
  add column if not exists report_hour int not null default 8;          -- 월요일 보고서 시각 (한국 시각)

do $$ begin
  alter table public.dir_rules add constraint dir_rules_rank_scope_ck check (rank_scope in ('all', 'team', 'admin'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.dir_rules add constraint dir_rules_task_scope_ck check (task_scope in ('all', 'direct'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.dir_rules add constraint dir_rules_confirm_by_ck check (confirm_by in ('lead', 'issuer'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.dir_rules add constraint dir_rules_dm_ck check (dm_before_days between 0 and 14 and dm_every_hours between 1 and 24
    and collect_hour between 0 and 23 and report_hour between 0 and 23);
exception when duplicate_object then null; end $$;

alter table public.dir_assignments
  add column if not exists dm_count int not null default 0,              -- 센스톡으로 알린 횟수
  add column if not exists last_dm_at timestamptz;                       -- 마지막으로 알린 때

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
    rank_scope = coalesce(nullif(p ->> 'rank_scope', ''), rank_scope),
    task_scope = coalesce(nullif(p ->> 'task_scope', ''), task_scope),
    confirm_by = coalesce(nullif(p ->> 'confirm_by', ''), confirm_by),
    dm_on = coalesce((p ->> 'dm_on')::boolean, dm_on),
    dm_before_days = coalesce((p ->> 'dm_before_days')::int, dm_before_days),
    dm_every_hours = coalesce((p ->> 'dm_every_hours')::int, dm_every_hours),
    collect_hour = coalesce((p ->> 'collect_hour')::int, collect_hour),
    report_hour = coalesce((p ->> 'report_hour')::int, report_hour),
    updated_at = now()
  where id = 1;
  if exists (select 1 from public.dir_rules where id = 1 and w_ontime + w_done + w_late <> 100) then
    raise exception '점수 세 칸의 합은 100이어야 합니다.';
  end if;
end $$;

-- 2) 같은 지시는 하나로 -----------------------------------------------------------------------
-- 띄어쓰기·문장부호를 빼고 비교합니다.
create or replace function public.dir_norm(p text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(coalesce(p, ''), '[[:space:][:punct:]·「」『』“”‘’]+', '', 'g'));
$$;

create or replace function public.dir_intake_add(p_key text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; c int; v_scope text; v_norm text; v_src text;
begin
  if not exists (select 1 from public.dir_intake_tokens t where t.key_hash = public.key_hash(p_key)) then
    raise exception '수집 열쇠가 올바르지 않습니다.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception '후보는 한 번에 200개까지 넣을 수 있습니다.'; end if;
  select task_scope into v_scope from public.dir_rules where id = 1;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_src := r ->> 'source';
    -- 개별 업무를 「직접 올린 일만」 받기로 했으면 센스톡 과업의 개별 업무는 건너뜁니다
    if v_scope = 'direct' and v_src = 'senstalk_task' and coalesce(nullif(r ->> 'kind', ''), 'chairman') = 'task' then continue; end if;
    v_norm := public.dir_norm(r ->> 'title');
    if v_norm = '' then continue; end if;
    -- 같은 지시: 최근 30일 안에 같은 제목이 후보나 대장에 있으면 건너뜁니다
    if exists (select 1 from public.dir_intake i where public.dir_norm(i.title) = v_norm and i.status <> 'rejected'
                 and i.created_at > now() - interval '30 days')
       or exists (select 1 from public.directives d where public.dir_norm(d.title) = v_norm
                 and d.created_at > now() - interval '30 days') then
      continue;
    end if;
    insert into public.dir_intake (source, source_ref, source_url, excerpt, title, kind, issued_by, issued_on, team,
                                   assignee_name, assignee_email, due_on)
    values (v_src, nullif(left(r ->> 'source_ref', 200), ''), nullif(r ->> 'source_url', ''),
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

-- 후보를 이미 있는 지시에 묶기 (새 지시를 만들지 않음)
create or replace function public.dir_intake_merge(p_id uuid, p_directive uuid, p_actor text) returns void
language plpgsql security definer set search_path = public as $$
declare v_actor text := public.dir_actor(p_actor);
begin
  if not exists (select 1 from public.directives where id = p_directive) then raise exception '묶을 지시를 찾지 못했습니다.'; end if;
  update public.dir_intake set status = 'approved', directive_id = p_directive, decided_by = v_actor, decided_at = now()
  where id = p_id and status = 'pending';
  if not found then raise exception '이미 처리된 후보입니다.'; end if;
end $$;

-- 3) 센스톡 개인 메시지 독려 ----------------------------------------------------------------------
-- 보낼 차례인 담당 목록 (수집 열쇠로). dm_on 이 꺼져 있으면 빈 목록입니다.
create or replace function public.dir_dm_queue(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v public.dir_rules; v_today date := public.kst_today();
begin
  if not exists (select 1 from public.dir_intake_tokens t where t.key_hash = public.key_hash(p_key)) then
    raise exception '수집 열쇠가 올바르지 않습니다.';
  end if;
  select * into v from public.dir_rules where id = 1;
  if not v.dm_on then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'team', a.team, 'assignee_name', a.assignee_name, 'assignee_email', a.assignee_email,
      'title', d.title, 'due_on', a.due_on, 'days_left', a.due_on - v_today, 'dm_count', a.dm_count,
      'message', format('[회장님 지시 이행] 「%s」 %s. 끝났으면 완료 보고를, 사정이 있으면 연장 요청이나 막힘 알림을 남겨 주세요. https://ai-archive-one.vercel.app/directives',
        d.title,
        case when a.due_on > v_today then format('기한이 %s일 남았습니다(%s)', a.due_on - v_today, to_char(a.due_on, 'FMMM월 FMDD일'))
             when a.due_on = v_today then '기한이 오늘입니다'
             else format('기한(%s)이 %s일 지났습니다', to_char(a.due_on, 'FMMM월 FMDD일'), v_today - a.due_on) end))
      order by a.due_on, a.team)
    from public.dir_assignments a join public.directives d on d.id = a.directive_id
    where a.status = 'open' and a.due_on is not null
      and (a.assignee_name is not null or a.assignee_email is not null)
      and a.due_on <= v_today + v.dm_before_days
      and (a.last_dm_at is null or a.last_dm_at <= now() - make_interval(hours => v.dm_every_hours) + interval '5 minutes')
  ), '[]'::jsonb);
end $$;

-- 보낸 뒤 표시 (다음 차례는 dm_every_hours 뒤)
create or replace function public.dir_dm_sent(p_key text, p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from public.dir_intake_tokens t where t.key_hash = public.key_hash(p_key)) then
    raise exception '수집 열쇠가 올바르지 않습니다.';
  end if;
  update public.dir_assignments set dm_count = dm_count + 1, last_dm_at = now()
  where id = any (coalesce(p_ids, '{}')) and status = 'open';
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.dir_norm(text) from public, anon, authenticated;
grant execute on function public.dir_set_rules(text, jsonb), public.dir_intake_add(text, jsonb),
  public.dir_intake_merge(uuid, uuid, text), public.dir_dm_queue(text), public.dir_dm_sent(text, uuid[]) to anon, authenticated;
