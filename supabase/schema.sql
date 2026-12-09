-- 팀별 AI 산출물 보관함 — Supabase 스키마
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

-- 2) 카테고리 --------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 20),
  sort int not null default 100,
  created_at timestamptz not null default now()
);

insert into public.categories (name, sort) values ('AI산출물', 1), ('아티팩트', 2)
on conflict (name) do nothing;

-- 부서 (정해 둔 순서대로 카테고리 안을 나눕니다. 부서를 바꾸려면 이 목록을 고치세요)
create table if not exists public.teams (
  name text primary key check (char_length(name) between 1 and 60),
  sort int not null default 100
);
insert into public.teams (name, sort) values
  ('영업부', 1), ('재경부', 2), ('인사총무부', 3), ('인테리어부', 4), ('PC가맹부', 5),
  ('벌툰', 6), ('디자인부', 7), ('마케팅부', 8), ('알앤디', 9)
on conflict (name) do update set sort = excluded.sort;

-- 3) 산출물 ----------------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  team text not null check (char_length(team) between 1 and 60)
    references public.teams (name) on update cascade on delete restrict,
  category text not null references public.categories (name) on update cascade on delete restrict,
  url text check (url is null or url ~* '^https://'),
  description text check (description is null or char_length(description) <= 2000),
  tags text[] not null default '{}',
  file_path text,
  file_name text,
  author_id uuid default auth.uid() references auth.users (id) on delete set null,
  author_name text check (author_name is null or char_length(author_name) <= 40),
  author_email text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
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
alter table public.categories enable row level security;
alter table public.teams enable row level security;
alter table public.items enable row level security;

grant select, insert, update, delete on public.categories, public.items to authenticated;
-- 보기는 로그인 없이 누구나 (읽기 전용). 등록자 이메일(author_email)은 로그인한 사람에게만 보입니다.
revoke all on public.items, public.categories, public.allowed_domains, public.admins from anon;
revoke all on public.teams from anon, authenticated;
grant select on public.teams to anon, authenticated;
grant select on public.categories to anon;
grant select (id, title, team, category, url, description, tags, file_path, file_name,
              author_id, author_name, created_at, updated_at) on public.items to anon;
revoke execute on function public.is_member(), public.is_admin() from public, anon;
grant execute on function public.is_member(), public.is_admin() to authenticated;

drop policy if exists cat_read on public.categories;
drop policy if exists cat_add on public.categories;
drop policy if exists cat_admin_upd on public.categories;
drop policy if exists cat_admin_del on public.categories;
create policy cat_read on public.categories for select to anon, authenticated using (true);
drop policy if exists team_read on public.teams;
create policy team_read on public.teams for select to anon, authenticated using (true);
create policy cat_add on public.categories for insert to authenticated with check (public.is_member());
create policy cat_admin_upd on public.categories for update to authenticated using (public.is_admin());
create policy cat_admin_del on public.categories for delete to authenticated using (public.is_admin());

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
  r.category := p ->> 'category';
  r.url := nullif(btrim(coalesce(p ->> 'url', '')), '');
  r.description := nullif(btrim(coalesce(p ->> 'description', '')), '');
  r.tags := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) limit 10), '{}');
  r.author_name := nullif(btrim(coalesce(p ->> 'author_name', '')), '');
  r.file_path := nullif(p ->> 'file_path', '');
  r.file_name := nullif(p ->> 'file_name', '');
  if r.file_path is not null and r.file_path not like 'anon/%' then
    raise exception '첨부 경로가 올바르지 않습니다.';
  end if;
  return r;
end $$;

create or replace function public.add_item_with_key(p_row jsonb, p_key text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.items := public.item_from_json(p_row); v_id uuid;
begin
  if length(coalesce(p_key, '')) < 20 then raise exception '수정 열쇠가 올바르지 않습니다.'; end if;
  insert into public.items (title, team, category, url, description, tags, file_path, file_name,
                            author_id, author_name, author_email)
  values (r.title, r.team, r.category, r.url, r.description, r.tags, r.file_path, r.file_name,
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
    raise exception '이 산출물을 수정할 권한이 없습니다.';
  end if;
  update public.items set title = r.title, team = r.team, category = r.category, url = r.url,
    description = r.description, tags = r.tags, author_name = r.author_name,
    file_path = r.file_path, file_name = r.file_name
  where id = p_id;
end $$;

create or replace function public.delete_item_with_key(p_id uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.item_keys k where k.item_id = p_id and k.key_hash = public.key_hash(p_key)) then
    raise exception '이 산출물을 삭제할 권한이 없습니다.';
  end if;
  delete from public.items where id = p_id;
end $$;

revoke execute on function public.item_from_json(jsonb), public.key_hash(text) from public, anon, authenticated;
revoke execute on function public.add_item_with_key(jsonb, text), public.edit_item_with_key(uuid, text, jsonb),
  public.delete_item_with_key(uuid, text) from public;
grant execute on function public.add_item_with_key(jsonb, text), public.edit_item_with_key(uuid, text, jsonb),
  public.delete_item_with_key(uuid, text) to anon, authenticated;

-- 카테고리 추가도 로그인 없이 (삭제는 관리자만)
grant insert (name, sort) on public.categories to anon;
drop policy if exists cat_add on public.categories;
create policy cat_add on public.categories for insert to anon, authenticated with check (true);

-- 로그인 없이 올리는 첨부 파일은 anon/ 폴더에만
drop policy if exists att_add_anon on storage.objects;
create policy att_add_anon on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = 'anon');

-- 7) 회사 설정 — 아래 두 줄의 값을 바꿔서 실행하세요 --------------------------
-- insert into public.allowed_domains (domain) values ('회사도메인.com') on conflict do nothing;
-- insert into public.admins (email) values ('관리자@회사도메인.com') on conflict do nothing;
