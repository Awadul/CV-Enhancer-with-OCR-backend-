-- Base schema for a NEW, empty Supabase project. Run it first, then the files listed in README.md in order.
-- It refuses to run on an existing database: later migrations tighten some of these functions and
-- policies, and running the originals again would undo that.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public.saved_cvs') IS NOT NULL OR to_regclass('public.user_profiles') IS NOT NULL THEN
    RAISE EXCEPTION 'The base schema is only for an empty database. This one already has the app tables.';
  END IF;
END $$;

-- Supabase Database Schema (Single Source of Truth)
-- Last Updated: 2026-06-25T20:10:00+05:00

-- Create user_profiles table linked to Supabase Auth users
CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    first_name TEXT,
    last_name TEXT,
    title TEXT,
    summary TEXT,
    contact JSONB DEFAULT '{}'::jsonb,
    education JSONB DEFAULT '[]'::jsonb,
    experience JSONB DEFAULT '[]'::jsonb,
    projects JSONB DEFAULT '[]'::jsonb,
    skills JSONB DEFAULT '[]'::jsonb,
    certifications JSONB DEFAULT '[]'::jsonb,
    languages_spoken JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable Row-Level Security (RLS)
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any to avoid duplication
DROP POLICY IF EXISTS "Allow authenticated users to read their own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Allow authenticated users to upsert their own profile" ON public.user_profiles;

-- Create RLS Policies
-- Allow authenticated users to read their own profile details
CREATE POLICY "Allow authenticated users to read their own profile" 
ON public.user_profiles 
FOR SELECT 
TO authenticated 
USING (auth.uid() = id);

-- Allow authenticated users to insert/update their own profile details
CREATE POLICY "Allow authenticated users to upsert their own profile" 
ON public.user_profiles 
FOR ALL 
TO authenticated 
USING (auth.uid() = id) 
WITH CHECK (auth.uid() = id);

-- Create automatic timestamp trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Bind the trigger function to user_profiles updates
DROP TRIGGER IF EXISTS update_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER update_user_profiles_updated_at
    BEFORE UPDATE ON public.user_profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Create table for multiple saved CVs/projects
CREATE TABLE IF NOT EXISTS public.saved_cvs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    theme_id TEXT NOT NULL DEFAULT 'latex',
    options JSONB NOT NULL DEFAULT '{}'::jsonb,
    cv_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    snapshot_data TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable Row-Level Security
ALTER TABLE public.saved_cvs ENABLE ROW LEVEL SECURITY;

-- Create RLS Policies
DROP POLICY IF EXISTS "Allow authenticated users to read their own saved CVs" ON public.saved_cvs;
CREATE POLICY "Allow authenticated users to read their own saved CVs"
ON public.saved_cvs FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow authenticated users to insert their own CVs" ON public.saved_cvs;
CREATE POLICY "Allow authenticated users to insert their own CVs"
ON public.saved_cvs FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow authenticated users to update their own CVs" ON public.saved_cvs;
CREATE POLICY "Allow authenticated users to update their own CVs"
ON public.saved_cvs FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow authenticated users to delete their own CVs" ON public.saved_cvs;
CREATE POLICY "Allow authenticated users to delete their own CVs"
ON public.saved_cvs FOR DELETE TO authenticated
USING (auth.uid() = user_id);

-- Enable updated_at trigger
DROP TRIGGER IF EXISTS update_saved_cvs_updated_at ON public.saved_cvs;
CREATE TRIGGER update_saved_cvs_updated_at
    BEFORE UPDATE ON public.saved_cvs
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- User subscriptions table
CREATE TABLE IF NOT EXISTS user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  plan_id TEXT NOT NULL DEFAULT 'starter' CHECK (plan_id IN ('starter', 'pro', 'premium', 'enterprise')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'canceled', 'past_due', 'trialing')),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Usage tracking table (per-feature counters)
CREATE TABLE IF NOT EXISTS user_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  jobSearchesPerDay INT DEFAULT 0,
  atsScansPerMonth INT DEFAULT 0,
  interviewsPerMonth INT DEFAULT 0,
  resumeProjects INT DEFAULT 0,
  coverLettersPerMonth INT DEFAULT 0,
  networkContacts INT DEFAULT 0,
  bios_per_month INT NOT NULL DEFAULT 0,
  last_reset DATE DEFAULT CURRENT_DATE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Function to increment usage for a feature
CREATE OR REPLACE FUNCTION increment_usage(
  p_user_id UUID,
  p_feature TEXT
) RETURNS VOID AS $$
BEGIN
  INSERT INTO user_usage (user_id, last_reset)
  VALUES (p_user_id, CURRENT_DATE)
  ON CONFLICT (user_id) DO NOTHING;

  EXECUTE format(
    'UPDATE user_usage SET %I = COALESCE(%I, 0) + 1, updated_at = NOW() WHERE user_id = $1',
    p_feature, p_feature
  ) USING p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to reset daily counters
CREATE OR REPLACE FUNCTION reset_daily_usage()
RETURNS VOID AS $$
BEGIN
  UPDATE user_usage
  SET jobSearchesPerDay = 0,
      last_reset = CURRENT_DATE
  WHERE last_reset < CURRENT_DATE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS policies
ALTER TABLE user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own subscription"
  ON user_subscriptions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own usage"
  ON user_usage FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update own usage"
  ON user_usage FOR UPDATE
  USING (auth.uid() = user_id);

-- Triggers
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON user_subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER set_usage_updated_at
  BEFORE UPDATE ON user_usage
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Saved jobs, applications and activity. Migrations 002 and 003 add the newer application columns.
CREATE TABLE public.saved_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  job_data JSONB NOT NULL,
  notes TEXT DEFAULT '',
  collection TEXT DEFAULT 'Saved',
  reminder_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, job_id)
);
CREATE INDEX idx_saved_jobs_user_id ON public.saved_jobs (user_id);

CREATE TABLE public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_data JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'wishlist',
  notes TEXT DEFAULT '',
  recruiter_name TEXT DEFAULT '',
  recruiter_email TEXT DEFAULT '',
  interview_date TIMESTAMPTZ,
  salary_expected TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_applications_user_id ON public.applications (user_id);
CREATE INDEX idx_applications_status ON public.applications (user_id, status);

CREATE TABLE public.resume_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  job_id TEXT,
  job_title TEXT,
  employer_name TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own saved jobs" ON public.saved_jobs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own saved jobs" ON public.saved_jobs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own saved jobs" ON public.saved_jobs FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own saved jobs" ON public.saved_jobs FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own applications" ON public.applications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own applications" ON public.applications FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own applications" ON public.applications FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own applications" ON public.applications FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.resume_analytics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own analytics" ON public.resume_analytics FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own analytics" ON public.resume_analytics FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- Saved Cover Letters table
-- Run this in the Supabase SQL Editor (or via your migration tool).
-- Mirrors the `saved_jobs` table pattern already used by the app.
-- ============================================================

create table if not exists public.saved_cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id text,
  job_title text,
  company_name text,
  cv_title text,
  cover_letter text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One saved letter per (user, job). Re-saving updates the existing row.
  unique (user_id, job_id)
);

-- Faster lookups per user.
create index if not exists saved_cover_letters_user_idx
  on public.saved_cover_letters (user_id);

-- Row Level Security: users can only see/manage their own letters.
alter table public.saved_cover_letters enable row level security;

drop policy if exists "Users manage own cover letters" on public.saved_cover_letters;
create policy "Users manage own cover letters"
  on public.saved_cover_letters
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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

-- ============================================================
-- Networking CRM table
-- Track professional connections, follow-ups, and relationship status.
-- ============================================================

create table if not exists public.network_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  company text not null default '',
  role text not null default '',
  connection_type text not null default 'other',
  email text not null default '',
  phone text not null default '',
  linkedin_url text not null default '',
  last_contact timestamptz,
  next_followup timestamptz,
  relationship_status text not null default 'new',
  notes text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists network_contacts_user_idx
  on public.network_contacts (user_id);

create index if not exists network_contacts_followup_idx
  on public.network_contacts (next_followup);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table public.network_contacts enable row level security;

drop policy if exists "Users manage own network contacts" on public.network_contacts;
create policy "Users manage own network contacts"
  on public.network_contacts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Question Bank Progress table
-- Tracks user bookmarks and completion status for question bank.
-- ============================================================

create table if not exists public.question_bank_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null,
  bookmarked boolean not null default false,
  completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per (user, question)
create unique index if not exists question_bank_progress_user_question_idx
  on public.question_bank_progress (user_id, question_id);

-- Faster lookups per user.
create index if not exists question_bank_progress_user_idx
  on public.question_bank_progress (user_id);

-- Row Level Security: users can only see/manage their own progress.
alter table public.question_bank_progress enable row level security;

drop policy if exists "Users manage own question progress" on public.question_bank_progress;
create policy "Users manage own question progress"
  on public.question_bank_progress
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Collaborative CV Review tables
-- Enables shareable read-only links + section-specific comments.
-- ============================================================

-- Shareable links for a CV. One row per shared CV.
create table if not exists public.cv_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  cv_id uuid not null,
  cv_name text not null default '',
  share_token text not null unique,
  is_active boolean not null default true,
  allow_comments boolean not null default true,
  created_at timestamptz not null default now()
);

-- Faster lookups per owner.
create index if not exists cv_shares_user_idx
  on public.cv_shares (user_id);

-- Faster lookups by token (used by public review page).
create index if not exists cv_shares_token_idx
  on public.cv_shares (share_token);

-- Section-specific comments on a shared CV.
create table if not exists public.cv_comments (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.cv_shares (id) on delete cascade,
  reviewer_name text not null,
  section text not null,
  section_index integer not null default -1,
  content text not null,
  parent_id uuid references public.cv_comments (id) on delete cascade,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- Faster lookups per share.
create index if not exists cv_comments_share_idx
  on public.cv_comments (share_id);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table public.cv_shares enable row level security;
alter table public.cv_comments enable row level security;

-- cv_shares: Anyone can read active shares (no auth needed for review link).
drop policy if exists "Public can view active shares" on public.cv_shares;
create policy "Public can view active shares"
  on public.cv_shares
  for select
  using (is_active = true);

-- cv_shares: Owner can manage their own shares.
drop policy if exists "Users manage own shares" on public.cv_shares;
create policy "Users manage own shares"
  on public.cv_shares
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- cv_comments: Anyone can read comments on active shares.
drop policy if exists "Public can view comments on active shares" on public.cv_comments;
create policy "Public can view comments on active shares"
  on public.cv_comments
  for select
  using (
    exists (
      select 1 from public.cv_shares
      where cv_shares.id = cv_comments.share_id
      and cv_shares.is_active = true
    )
  );

-- cv_comments: Anyone can insert comments on active shares that allow comments.
drop policy if exists "Anyone can insert comments on active shares" on public.cv_comments;
create policy "Anyone can insert comments on active shares"
  on public.cv_comments
  for insert
  with check (
    exists (
      select 1 from public.cv_shares
      where cv_shares.id = share_id
      and cv_shares.is_active = true
      and cv_shares.allow_comments = true
    )
  );

-- cv_comments: Owner can update/delete comments on their shares.
-- PostgreSQL allows one command per policy, so these are two policies.
drop policy if exists "Owner can manage comments on own shares" on public.cv_comments;
drop policy if exists "Owner can update comments on own shares" on public.cv_comments;
create policy "Owner can update comments on own shares"
  on public.cv_comments
  for update
  using (
    exists (
      select 1 from public.cv_shares
      where cv_shares.id = cv_comments.share_id
      and cv_shares.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.cv_shares
      where cv_shares.id = cv_comments.share_id
      and cv_shares.user_id = auth.uid()
    )
  );

drop policy if exists "Owner can delete comments on own shares" on public.cv_comments;
create policy "Owner can delete comments on own shares"
  on public.cv_comments
  for delete
  using (
    exists (
      select 1 from public.cv_shares
      where cv_shares.id = cv_comments.share_id
      and cv_shares.user_id = auth.uid()
    )
  );

COMMIT;
