create table if not exists public.saved_bios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  format text not null,
  tone text not null,
  bio_text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_bios_user_idx
  on public.saved_bios (user_id);

alter table public.saved_bios enable row level security;

drop policy if exists "Users manage own saved bios" on public.saved_bios;
create policy "Users manage own saved bios"
  on public.saved_bios
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
