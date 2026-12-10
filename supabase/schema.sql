-- 부서별 AI 자동화 모음 — Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여 넣고 실행하세요. 여러 번 실행해도 안전합니다.

-- 1) 접속 허용 도메인 / 관리자 ---------------------------------------------
create table if not exists public.allowed_domains (
  domain text primary key
);
create table if not exists public.admins (
  email text primary key
);

-- 로그인한 사람의 이메일 도메인이 허용 목록에 있는지
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_domains d
    where lower(d.domain) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 2))
  );
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 2) 부서 (이 순서대로 화면에 나옵니다. 부서를 바꾸려면 이 목록을 고치세요) ---------
create table if not exists public.teams (
  name text primary key check (char_length(name) between 1 and 60),
  sort int not null default 100
);
insert into public.teams (name, sort) values
  ('영업부', 1), ('재경부', 2), ('인사총무부', 3), ('인테리어부', 4), ('PC가맹부', 5),
  ('벌툰', 6), ('디자인부', 7), ('마케팅부', 8), ('알앤디', 9), ('구매물류부', 10)
on conflict (name) do update set sort = excluded.sort;

-- 3) 자동화 ----------------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  team text not null check (char_length(team) between 1 and 60)
    references public.teams (name) on update cascade on delete restrict,
  url text check (url is null or url ~* '^https://'),
  description text check (description is null or char_length(description) <= 2000),
  tags text[] not null default '{}',
  tools text[] not null default '{}' constraint items_tools_max check (cardinality(tools) <= 10),  -- 자동화 도구
  file_path text,
  file_name text,
  author_id uuid default auth.uid() references auth.users (id) on delete set null,
  author_name text check (author_name is null or char_length(author_name) <= 40),
  author_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.items add column if not exists tools text[] not null default '{}';
alter table public.items add column if not exists thumb_path text;  -- 썸네일 이미지(공개 버킷 thumbs)
create index if not exists items_created_at_idx on public.items (created_at desc);
create index if not exists items_team_idx on public.items (team);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before update on public.items
for each row execute function public.touch_updated_at();

-- 4) 권한(RLS) -------------------------------------------------------------
alter table public.allowed_domains enable row level security;
alter table public.admins enable row level security;
alter table public.teams enable row level security;
alter table public.items enable row level security;

grant select, insert, update, delete on public.items to authenticated;
-- 보기는 로그인 없이 누구나 (읽기 전용). 등록자 이메일(author_email)은 로그인한 사람에게만 보입니다.
revoke all on public.items, public.allowed_domains, public.admins from anon;
revoke all on public.teams from anon, authenticated;
grant select on public.teams to anon, authenticated;
grant select (id, title, team, url, description, tags, tools, file_path, file_name, thumb_path,
              author_id, author_name, created_at, updated_at) on public.items to anon;
revoke execute on function public.is_member(), public.is_admin() from public, anon;
grant execute on function public.is_member(), public.is_admin() to authenticated;

drop policy if exists team_read on public.teams;
create policy team_read on public.teams for select to anon, authenticated using (true);

drop policy if exists item_read on public.items;
drop policy if exists item_add on public.items;
drop policy if exists item_upd on public.items;
drop policy if exists item_del on public.items;
create policy item_read on public.items for select to anon, authenticated using (true);
create policy item_add on public.items for insert to authenticated
  with check (public.is_member() and author_id = auth.uid());
create policy item_upd on public.items for update to authenticated
  using (public.is_member() and (author_id = auth.uid() or public.is_admin()))
  with check (public.is_member());
create policy item_del on public.items for delete to authenticated
  using (public.is_member() and (author_id = auth.uid() or public.is_admin()));

-- 5) 첨부 파일 저장소 (비공개 버킷) ------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 52428800)
on conflict (id) do nothing;

drop policy if exists att_read on storage.objects;
drop policy if exists att_add on storage.objects;
drop policy if exists att_del on storage.objects;
create policy att_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'attachments');
create policy att_add on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy att_del on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.is_member()
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- 6) 로그인 없이 등록 -------------------------------------------------------
-- 로그인하지 않은 사람은 등록할 때 받은 "수정 열쇠"(브라우저에 보관)로만 수정·삭제합니다.
-- 열쇠 원문은 저장하지 않고 해시만 보관하며, 이 표는 누구도 직접 읽을 수 없습니다.
create table if not exists public.item_keys (
  item_id uuid primary key references public.items (id) on delete cascade,
  key_hash text not null
);
alter table public.item_keys enable row level security;
revoke all on public.item_keys from anon, authenticated;

create or replace function public.key_hash(p_key text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
$$;

create or replace function public.item_from_json(p jsonb) returns public.items
language plpgsql stable set search_path = public as $$
declare r public.items;
begin
  r.title := btrim(p ->> 'title');
  r.team := btrim(p ->> 'team');
  r.url := nullif(btrim(coalesce(p ->> 'url', '')), '');
  r.description := nullif(btrim(coalesce(p ->> 'description', '')), '');
  r.tags := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) limit 10), '{}');
  r.tools := coalesce(array(select left(btrim(x), 40) from jsonb_array_elements_text(coalesce(p -> 'tools', '[]'::jsonb)) x
                            where btrim(x) <> '' limit 10), '{}');
  r.author_name := nullif(btrim(coalesce(p ->> 'author_name', '')), '');
  r.file_path := nullif(p ->> 'file_path', '');
  r.file_name := nullif(p ->> 'file_name', '');
  r.thumb_path := nullif(p ->> 'thumb_path', '');
  if r.file_path is not null and r.file_path not like 'anon/%' then
    raise exception '첨부 경로가 올바르지 않습니다.';
  end if;
  if r.thumb_path is not null and r.thumb_path not like 'anon/%' then
    raise exception '썸네일 경로가 올바르지 않습니다.';
  end if;
  return r;
end $$;

create or replace function public.add_item_with_key(p_row jsonb, p_key text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.items := public.item_from_json(p_row); v_id uuid;
begin
  if length(coalesce(p_key, '')) < 20 then raise exception '수정 열쇠가 올바르지 않습니다.'; end if;
  insert into public.items (title, team, url, description, tags, tools, file_path, file_name, thumb_path,
                            author_id, author_name, author_email)
  values (r.title, r.team, r.url, r.description, r.tags, r.tools, r.file_path, r.file_name, r.thumb_path,
          auth.uid(), r.author_name, auth.jwt() ->> 'email')
  returning id into v_id;
  insert into public.item_keys (item_id, key_hash) values (v_id, public.key_hash(p_key));
  return v_id;
end $$;

create or replace function public.edit_item_with_key(p_id uuid, p_key text, p_row jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r public.items := public.item_from_json(p_row);
begin
  if not exists (select 1 from public.item_keys k where k.item_id = p_id and k.key_hash = public.key_hash(p_key)) then
    raise exception '이 자동화를 수정할 권한이 없습니다.';
  end if;
  update public.items set title = r.title, team = r.team, url = r.url,
    description = r.description, tags = r.tags, tools = r.tools, author_name = r.author_name,
    file_path = r.file_path, file_name = r.file_name, thumb_path = r.thumb_path
  where id = p_id;
end $$;

create or replace function public.delete_item_with_key(p_id uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.item_keys k where k.item_id = p_id and k.key_hash = public.key_hash(p_key)) then
    raise exception '이 자동화를 삭제할 권한이 없습니다.';
  end if;
  delete from public.items where id = p_id;
end $$;

revoke execute on function public.item_from_json(jsonb), public.key_hash(text) from public, anon, authenticated;
revoke execute on function public.add_item_with_key(jsonb, text), public.edit_item_with_key(uuid, text, jsonb),
  public.delete_item_with_key(uuid, text) from public;
grant execute on function public.add_item_with_key(jsonb, text), public.edit_item_with_key(uuid, text, jsonb),
  public.delete_item_with_key(uuid, text) to anon, authenticated;

-- 로그인 없이 올리는 첨부 파일은 anon/ 폴더에만
drop policy if exists att_add_anon on storage.objects;
create policy att_add_anon on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = 'anon');

-- 8) 썸네일 이미지 (공개 버킷: 목록 카드에 보이는 이미지) -----------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbs', 'thumbs', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 로그인 없이 올리는 썸네일은 anon/ 폴더에만, 로그인한 구성원은 자기 폴더에
drop policy if exists thumb_add_anon on storage.objects;
create policy thumb_add_anon on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'thumbs' and (storage.foldername(name))[1] = 'anon');
drop policy if exists thumb_add on storage.objects;
create policy thumb_add on storage.objects for insert to authenticated
  with check (bucket_id = 'thumbs' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists thumb_del on storage.objects;
create policy thumb_del on storage.objects for delete to authenticated
  using (bucket_id = 'thumbs' and public.is_member()
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- 7) 회사 설정 — 아래 두 줄의 값을 바꿔서 실행하세요 --------------------------
-- insert into public.allowed_domains (domain) values ('회사도메인.com') on conflict do nothing;
-- insert into public.admins (email) values ('관리자@회사도메인.com') on conflict do nothing;

-- 9) 자세히 보기 글 · 회장님 열람 확인 ------------------------------------------
-- detail: 자세히 보기 본문(마크다운). Claude 의 youtube-visual-manual 스킬로 써서 붙여 넣습니다.
-- boss_shared: 등록자가 "회장님(boss@isens.camp)이 볼 수 있게 공유했다"고 확인한 값
-- boss_check: AI 가 아티팩트 공유 상태를 점검한 결과 (ok: 회장님 열람 가능, users: 특정인 공유라 확인 필요, blocked: 열 수 없음)
alter table public.items add column if not exists detail text;
alter table public.items drop constraint if exists items_detail_len;
alter table public.items add constraint items_detail_len check (detail is null or char_length(detail) <= 60000);
alter table public.items add column if not exists boss_shared boolean not null default false;
alter table public.items add column if not exists boss_check text;
alter table public.items drop constraint if exists items_boss_check;
alter table public.items add constraint items_boss_check check (boss_check is null or boss_check in ('ok', 'users', 'blocked'));
alter table public.items add column if not exists boss_checked_at timestamptz;
grant select (detail, boss_shared, boss_check, boss_checked_at) on public.items to anon;

-- Claude 아티팩트 링크는 회장님 공유를 확인해야 올라갑니다(반려). AI 점검 결과는 구성원이 직접 바꿀 수 없습니다.
create or replace function public.check_boss_share() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.boss_check := case when tg_op = 'INSERT' then null else old.boss_check end;
    new.boss_checked_at := case when tg_op = 'INSERT' then null else old.boss_checked_at end;
  end if;
  if tg_op = 'UPDATE' and new.url is distinct from old.url then
    new.boss_check := null;
    new.boss_checked_at := null;
  end if;
  if new.url ~* '^https://claude\.ai/artifact/' and not new.boss_shared
     and (tg_op = 'INSERT' or new.url is distinct from old.url or old.boss_shared) then
    raise exception '반려: 회장님(boss@isens.camp)이 따로 가입하지 않고 볼 수 있도록 아티팩트를 공유한 뒤, “회장님 공유 확인”에 체크하고 올려 주세요.';
  end if;
  return new;
end $$;
drop trigger if exists items_boss_share on public.items;
create trigger items_boss_share before insert or update on public.items
for each row execute function public.check_boss_share();

create or replace function public.item_from_json(p jsonb) returns public.items
language plpgsql stable set search_path = public as $$
declare r public.items;
begin
  r.title := btrim(p ->> 'title');
  r.team := btrim(p ->> 'team');
  r.url := nullif(btrim(coalesce(p ->> 'url', '')), '');
  r.description := nullif(btrim(coalesce(p ->> 'description', '')), '');
  r.tags := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) limit 10), '{}');
  r.tools := coalesce(array(select left(btrim(x), 40) from jsonb_array_elements_text(coalesce(p -> 'tools', '[]'::jsonb)) x
                            where btrim(x) <> '' limit 10), '{}');
  r.author_name := nullif(btrim(coalesce(p ->> 'author_name', '')), '');
  r.file_path := nullif(p ->> 'file_path', '');
  r.file_name := nullif(p ->> 'file_name', '');
  r.thumb_path := nullif(p ->> 'thumb_path', '');
  r.detail := nullif(btrim(coalesce(p ->> 'detail', '')), '');
  r.boss_shared := coalesce((p ->> 'boss_shared')::boolean, false);
  if r.file_path is not null and r.file_path not like 'anon/%' then
    raise exception '첨부 경로가 올바르지 않습니다.';
  end if;
  if r.thumb_path is not null and r.thumb_path not like 'anon/%' then
    raise exception '썸네일 경로가 올바르지 않습니다.';
  end if;
  return r;
end $$;

create or replace function public.add_item_with_key(p_row jsonb, p_key text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.items := public.item_from_json(p_row); v_id uuid;
begin
  if length(coalesce(p_key, '')) < 20 then raise exception '수정 열쇠가 올바르지 않습니다.'; end if;
  insert into public.items (title, team, url, description, tags, tools, file_path, file_name, thumb_path,
                            detail, boss_shared, author_id, author_name, author_email)
  values (r.title, r.team, r.url, r.description, r.tags, r.tools, r.file_path, r.file_name, r.thumb_path,
          r.detail, r.boss_shared, auth.uid(), r.author_name, auth.jwt() ->> 'email')
  returning id into v_id;
  insert into public.item_keys (item_id, key_hash) values (v_id, public.key_hash(p_key));
  return v_id;
end $$;

create or replace function public.edit_item_with_key(p_id uuid, p_key text, p_row jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r public.items := public.item_from_json(p_row);
begin
  if not exists (select 1 from public.item_keys k where k.item_id = p_id and k.key_hash = public.key_hash(p_key)) then
    raise exception '이 자동화를 수정할 권한이 없습니다.';
  end if;
  update public.items set title = r.title, team = r.team, url = r.url,
    description = r.description, tags = r.tags, tools = r.tools, author_name = r.author_name,
    file_path = r.file_path, file_name = r.file_name, thumb_path = r.thumb_path,
    detail = r.detail, boss_shared = r.boss_shared
  where id = p_id;
end $$;

revoke execute on function public.item_from_json(jsonb), public.check_boss_share() from public, anon, authenticated;
