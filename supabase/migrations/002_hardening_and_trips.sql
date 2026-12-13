-- ============================================================================
-- BATANES SKYGUARD AI 1.0 — SUPABASE MIGRATION 002 (HARDENING & TRIPS)
-- Project Owner: Y & B Technology
-- Repeatable / Idempotent SQL Migration (PostgreSQL 15+)
-- ============================================================================

-- 1. User Preferences (Quiet hours, default station, language, wind unit)
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  default_station_id text not null default 'basco_airport' check (
    default_station_id in (
      'basco_airport',
      'itbayat_airport',
      'sabtang_port',
      'ivana_port',
      'mahatao_coast',
      'uyugan_coast'
    )
  ),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'fil', 'bilingual')),
  wind_unit text not null default 'kt' check (wind_unit in ('kt', 'kmh')),
  quiet_hours_enabled boolean not null default false,
  quiet_start_hour_manila integer not null default 22 check (quiet_start_hour_manila between 0 and 23),
  quiet_end_hour_manila integer not null default 6 check (quiet_end_hour_manila between 0 and 23),
  browser_push_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 2. Saved Trips & Flight Planner Records (Strictly user-isolated)
create table if not exists public.saved_trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  route text not null,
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
  travel_date date not null,
  flight_number_optional text not null default '',
  remind_7d boolean not null default true,
  remind_3d boolean not null default true,
  remind_same_day boolean not null default true,
  notify_weather_change boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_trips_user_date on public.saved_trips(user_id, travel_date);

-- 3. Forecast Revision History (Weather Change Detection)
create table if not exists public.weather_revisions (
  id uuid primary key default gen_random_uuid(),
  station_id text not null,
  recorded_at timestamptz not null default now(),
  temperature_c numeric(5,2),
  wind_speed_kt numeric(5,1),
  wind_gusts_kt numeric(5,1),
  surface_pressure_hpa numeric(6,1),
  precipitation_mm numeric(6,2),
  advisory_band text not null check (advisory_band in ('NOMINAL', 'WATCH', 'ELEVATED', 'SEVERE'))
);

create index if not exists idx_weather_revisions_station_time on public.weather_revisions(station_id, recorded_at desc);

-- 4. Password Recovery Tokens (Hashed token storage with short expiry)
create table if not exists public.password_recovery_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_password_recovery_user on public.password_recovery_tokens(user_id, expires_at desc);

-- 5. Hardening Columns on alert_subscriptions and notification_logs
alter table public.alert_subscriptions
  add column if not exists unsubscribe_token text unique;

alter table public.alert_subscriptions
  drop constraint if exists alert_subscriptions_channel_check;

alter table public.alert_subscriptions
  add constraint alert_subscriptions_channel_check
  check (channel in ('in_app', 'email', 'sms', 'browser_push'));

alter table public.notification_logs
  add column if not exists trip_id uuid references public.saved_trips(id) on delete set null,
  add column if not exists category text not null default 'threshold_alert',
  add column if not exists dedupe_key text,
  add column if not exists retry_count integer not null default 0,
  add column if not exists failed_reason text;

create unique index if not exists idx_notification_logs_dedupe
  on public.notification_logs(user_id, dedupe_key)
  where dedupe_key is not null;

-- 6. Enable RLS & Enforce Strict Ownership Isolation
alter table public.user_preferences enable row level security;
alter table public.saved_trips enable row level security;
alter table public.weather_revisions enable row level security;
alter table public.password_recovery_tokens enable row level security;

drop policy if exists "user_preferences_owner_all" on public.user_preferences;
create policy "user_preferences_owner_all" on public.user_preferences
  for all using (user_id = auth.uid() or public.is_skyguard_admin())
  with check (user_id = auth.uid() or public.is_skyguard_admin());

drop policy if exists "saved_trips_owner_all" on public.saved_trips;
create policy "saved_trips_owner_all" on public.saved_trips
  for all using (user_id = auth.uid() or public.is_skyguard_admin())
  with check (user_id = auth.uid() or public.is_skyguard_admin());

drop policy if exists "weather_revisions_authenticated_read" on public.weather_revisions;
create policy "weather_revisions_authenticated_read" on public.weather_revisions
  for select using (auth.role() = 'authenticated');

-- Password recovery tokens are strictly server-only via service_role (zero client access)
drop policy if exists "password_recovery_deny_client" on public.password_recovery_tokens;
create policy "password_recovery_deny_client" on public.password_recovery_tokens
  for all using (false) with check (false);
