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

-- 3) 산출물 ----------------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  team text not null check (char_length(team) between 1 and 60),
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
alter table public.items enable row level security;

grant select, insert, update, delete on public.categories, public.items to authenticated;
-- 보기는 로그인 없이 누구나 (읽기 전용). 등록자 이메일(author_email)은 로그인한 사람에게만 보입니다.
revoke all on public.items, public.categories, public.allowed_domains, public.admins from anon;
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

-- 6) 회사 설정 — 아래 두 줄의 값을 바꿔서 실행하세요 --------------------------
-- insert into public.allowed_domains (domain) values ('회사도메인.com') on conflict do nothing;
-- insert into public.admins (email) values ('관리자@회사도메인.com') on conflict do nothing;
