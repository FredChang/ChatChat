-- ChatChat Supabase Schema (Tables, Realtime, RLS, and Storage)
-- Run this entire script once in Supabase Dashboard -> SQL Editor.

-- 1. Rooms table
create table if not exists public.rooms (
  id text primary key check (char_length(id) between 1 and 40),
  name text not null check (char_length(name) between 1 and 50),
  description text not null default '' check (char_length(description) <= 120),
  created_at timestamptz not null default now()
);

-- 2. Messages table
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.rooms(id) on delete cascade,
  sender_nickname text not null check (char_length(sender_nickname) between 1 and 24),
  sender_color text not null default '#6366f1',
  sender_client_id text not null,
  text text not null default '' check (char_length(text) <= 4000),
  has_english boolean not null default false,
  has_coachable_text boolean not null default false,
  input_mode text check (input_mode in ('zh-to-en', 'en-coach') or input_mode is null),
  attachment jsonb,
  coach jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_room_created
  on public.messages (room_id, created_at asc);

-- 3. Seed default rooms
insert into public.rooms (id, name, description) values
  ('general', 'General 綜合聊天室', '文字、圖片、檔案自由交流'),
  ('english-practice', 'English Practice 英文練習', '中文轉直白英文 · 英文校正優化'),
  ('work-share', 'Files & Docs 檔案分享區', '團隊協作與文件圖片傳送')
on conflict (id) do nothing;

-- 4. Enable Realtime on rooms & messages
alter table public.messages replica identity full;
alter table public.rooms replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;

-- 5. Row Level Security (RLS)
alter table public.rooms enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Allow public read rooms" on public.rooms;
create policy "Allow public read rooms"
  on public.rooms for select
  using (true);

drop policy if exists "Allow public create rooms" on public.rooms;
create policy "Allow public create rooms"
  on public.rooms for insert
  with check (true);

drop policy if exists "Allow public read messages" on public.messages;
create policy "Allow public read messages"
  on public.messages for select
  using (true);

drop policy if exists "Allow public send messages" on public.messages;
create policy "Allow public send messages"
  on public.messages for insert
  with check (
    char_length(trim(text)) > 0 or attachment is not null
  );

-- Note: Updating `coach` column is handled exclusively by the Edge Function
-- using the service_role key, so clients cannot tamper with existing messages.

-- 6. Storage Bucket for Images & Files (20 MB limit)
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-uploads', 'chat-uploads', true, 20971520)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit;

drop policy if exists "Public read chat-uploads" on storage.objects;
create policy "Public read chat-uploads"
  on storage.objects for select
  using (bucket_id = 'chat-uploads');

drop policy if exists "Public upload chat-uploads" on storage.objects;
create policy "Public upload chat-uploads"
  on storage.objects for insert
  with check (bucket_id = 'chat-uploads');
