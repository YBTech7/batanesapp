-- ============================================================================
-- BATANES SKYGUARD AI 1.0 — SUPABASE POSTGRESQL SCHEMA & RLS MIGRATION
-- Project Owner: Y & B Technology
-- Database: Supabase PostgreSQL 15+ with Supabase Auth & Row Level Security
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles & RBAC (linked to auth.users when Supabase Auth is active)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  full_name text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  password_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Alert Subscriptions (Strictly user-isolated)
create table if not exists public.alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  station_id text not null check (
    station_id in (
      'basco_airport',
      'itbayat_airport',
      'sabtang_port',
      'ivana_port',
      'mahatao_coast',
      'uyugan_coast'
    )
  ),
  label text not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'sms')),
  destination text not null default '',
  min_wind_kt numeric(5,1) not null default 20,
  min_gust_kt numeric(5,1) not null default 25,
  min_rain_mm numeric(5,1) not null default 5,
  min_wave_m numeric(4,2) not null default 2.0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_alert_subscriptions_user on public.alert_subscriptions(user_id);
create index if not exists idx_alert_subscriptions_station on public.alert_subscriptions(station_id);

-- 3. Automated Weather Monitoring Rules (Admin managed)
create table if not exists public.monitoring_rules (
  id text primary key,
  station_id text not null,
  name text not null,
  wind_threshold_kt numeric(5,1) not null,
  gust_threshold_kt numeric(5,1) not null,
  rain_threshold_mm numeric(5,1) not null,
  wave_threshold_m numeric(4,2) not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 4. Automated Weather Monitoring Run History
create table if not exists public.monitoring_runs (
  id uuid primary key default gen_random_uuid(),
  triggered_by text not null check (triggered_by in ('scheduler', 'manual_admin', 'manual_user')),
  executed_at timestamptz not null default now(),
  stations_checked integer not null default 0,
  alerts_triggered integer not null default 0,
  highest_advisory_band text not null check (highest_advisory_band in ('NOMINAL', 'WATCH', 'ELEVATED', 'SEVERE')),
  summary text not null,
  findings jsonb not null default '[]'::jsonb
);

create index if not exists idx_monitoring_runs_executed_at on public.monitoring_runs(executed_at desc);

-- 5. Notification Dispatch & Dry-Run Logs (User-isolated)
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.alert_subscriptions(id) on delete set null,
  station_id text not null,
  channel text not null check (channel in ('in_app', 'email', 'sms')),
  destination_masked text not null,
  severity text not null check (severity in ('NOMINAL', 'WATCH', 'ELEVATED', 'SEVERE')),
  title text not null,
  message text not null,
  delivery_status text not null check (delivery_status in ('logged_in_app', 'queued_dry_run', 'credentials_unavailable')),
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_logs_user on public.notification_logs(user_id, created_at desc);

-- 6. AI Meteorological Analysis History (User-isolated)
create table if not exists public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  capability_id text not null,
  capability_title text not null,
  station_id text not null,
  station_name text not null,
  question text,
  model text not null,
  summary text not null,
  sections jsonb not null default '[]'::jsonb,
  advisory_band text not null check (advisory_band in ('NOMINAL', 'WATCH', 'ELEVATED', 'SEVERE')),
  compliance_disclaimer text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_analyses_user on public.ai_analyses(user_id, created_at desc);

-- 7. Security & Operations Audit Log (Admin-only read)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_email text not null,
  action text not null,
  target text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.alert_subscriptions enable row level security;
alter table public.monitoring_rules enable row level security;
alter table public.monitoring_runs enable row level security;
alter table public.notification_logs enable row level security;
alter table public.ai_analyses enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.is_skyguard_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Profiles: owners read/update own name; admins read all
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_skyguard_admin());

create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Alert Subscriptions: strict user isolation
create policy "subscriptions_owner_all" on public.alert_subscriptions
  for all using (user_id = auth.uid() or public.is_skyguard_admin())
  with check (user_id = auth.uid() or public.is_skyguard_admin());

-- Notification Logs: strict user isolation
create policy "notifications_owner_select" on public.notification_logs
  for select using (user_id = auth.uid() or public.is_skyguard_admin());

-- AI Analyses: strict user isolation
create policy "ai_analyses_owner_all" on public.ai_analyses
  for all using (user_id = auth.uid() or public.is_skyguard_admin())
  with check (user_id = auth.uid() or public.is_skyguard_admin());

-- Monitoring Rules & Runs: readable by authenticated users, writable by admins only
create policy "monitoring_rules_read" on public.monitoring_rules
  for select using (auth.role() = 'authenticated');

create policy "monitoring_rules_admin_write" on public.monitoring_rules
  for all using (public.is_skyguard_admin())
  with check (public.is_skyguard_admin());

create policy "monitoring_runs_read" on public.monitoring_runs
  for select using (auth.role() = 'authenticated');

-- Audit Logs: admin-only
create policy "audit_logs_admin_select" on public.audit_logs
  for select using (public.is_skyguard_admin());
