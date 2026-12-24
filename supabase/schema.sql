create table if not exists public.gallery_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.client_galleries (
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null,
  expires_at timestamptz not null,
  created_by uuid not null references auth.users (id),
  check (expires_at > created_at)
);

create table if not exists public.client_gallery_tokens (
  gallery_id uuid primary key references public.client_galleries (id) on delete cascade,
  token_hash text not null
);

alter table public.gallery_admins enable row level security;
alter table public.client_galleries enable row level security;
alter table public.client_gallery_tokens enable row level security;

create or replace function public.is_gallery_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gallery_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_gallery_admin() from public;
grant execute on function public.is_gallery_admin() to authenticated;
grant select on public.client_galleries to authenticated;
grant all on public.gallery_admins to service_role;
grant all on public.client_galleries to service_role;
grant all on public.client_gallery_tokens to service_role;

drop policy if exists "Admins can view client galleries" on public.client_galleries;
create policy "Admins can view client galleries"
  on public.client_galleries
  for select
  to authenticated
  using (public.is_gallery_admin());

insert into storage.buckets (id, name, public)
values ('client-galleries', 'client-galleries', false)
on conflict (id) do update set public = false;

drop policy if exists "Gallery admins can view uploaded files" on storage.objects;
create policy "Gallery admins can view uploaded files"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'client-galleries' and public.is_gallery_admin());

drop policy if exists "Gallery admins can upload files" on storage.objects;
create policy "Gallery admins can upload files"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'client-galleries' and public.is_gallery_admin());

drop policy if exists "Gallery admins can update files" on storage.objects;
create policy "Gallery admins can update files"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'client-galleries' and public.is_gallery_admin())
  with check (bucket_id = 'client-galleries' and public.is_gallery_admin());

drop policy if exists "Gallery admins can delete files" on storage.objects;
create policy "Gallery admins can delete files"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'client-galleries' and public.is_gallery_admin());
