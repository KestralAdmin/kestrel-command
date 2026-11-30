-- Kestrel Command: core tables
-- Runs on Supabase (Postgres 15+). Applied in order by scripts/apply-migrations.sh.

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;

-- People who can sign in. One row per Supabase Auth user.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null,
  role text not null default 'rep' check (role in ('rep', 'lead', 'manager', 'admin')),
  title text,
  team_lead uuid references public.profiles(id) on delete set null,
  target_dials int not null default 80 check (target_dials >= 0),
  colour text,
  active boolean not null default true,
  is_owner boolean not null default false,
  hubspot_owner_id text unique,
  invited_at timestamptz,
  activated_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now()
);

-- One row of settings for the whole workspace (prices, pay, targets, clearance, outcome mapping).
create table public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

-- Firms Kestrel books calls for.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  niche text,
  plan text not null default 'pilot' check (plan in ('pilot', 'ongoing')),
  status text not null default 'active' check (status in ('active', 'ended')),
  started_at timestamptz not null default now(),
  converted_at timestamptz,
  monthly numeric(10,2) not null default 1500,
  per_call numeric(10,2) not null default 150,
  pilot_price numeric(10,2) not null default 200,
  pilot_cap int not null default 10,
  target int not null default 10,
  contact text,
  email text,
  calendar text,
  icp text,
  definition text,
  offer text,
  script text,
  docs jsonb not null default '{"agreement": false, "dpa": false, "kickoff": false}',
  hubspot_company_id text,
  created_at timestamptz not null default now()
);

create table public.client_setters (
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (client_id, user_id)
);

create sequence public.invoice_number_seq start 1001;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('KES-' || nextval('public.invoice_number_seq')),
  client_id uuid not null references public.clients(id) on delete restrict,
  kind text not null check (kind in ('deposit', 'pilot', 'monthly', 'other')),
  period text,
  issued_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '14 days'),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  paid_at timestamptz,
  lines jsonb not null default '[]',
  total numeric(10,2) not null default 0,
  credited_by uuid references public.invoices(id) on delete set null,
  created_at timestamptz not null default now()
);

-- A call a setter booked for a client. Quality-checked, then accepted or rejected by the client.
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  setter_id uuid not null references public.profiles(id) on delete restrict default auth.uid(),
  firm text not null,
  contact text not null,
  contact_role text,
  hubspot_contact_id text,
  hubspot_call_id text,
  call_at timestamptz not null,
  size text,
  need text not null,
  timing text,
  notes text,
  qa_status text not null default 'pending' check (qa_status in ('pending', 'pass', 'fix', 'reject')),
  qa_by uuid references public.profiles(id) on delete set null,
  qa_at timestamptz,
  qa_checks jsonb not null default '{}',
  qa_reason text,
  decision text not null default 'pending' check (decision in ('pending', 'accepted', 'rejected')),
  decision_at timestamptz,
  decision_reason text,
  outcome text not null default 'upcoming' check (outcome in ('upcoming', 'held', 'noshow', 'rescheduled')),
  invoice_id uuid references public.invoices(id) on delete set null,
  created_at timestamptz not null default now()
);
create index bookings_setter_idx on public.bookings (setter_id, created_at);
create index bookings_client_idx on public.bookings (client_id, created_at);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  setter_id uuid not null references public.profiles(id) on delete restrict,
  period text,
  booking_ids uuid[] not null default '{}',
  bonus_client_ids uuid[] not null default '{}',
  amount numeric(10,2) not null,
  paid_at timestamptz not null default now(),
  paid_by uuid references public.profiles(id) on delete set null default auth.uid()
);

create table public.coaching (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  by_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  text text not null check (length(text) <= 2000),
  created_at timestamptz not null default now()
);

-- Scorecards on calls synced from HubSpot (Trellus recordings and summaries).
create table public.call_reviews (
  id uuid primary key default gen_random_uuid(),
  call_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  scores jsonb not null default '{}',
  comment text check (length(comment) <= 2000),
  created_at timestamptz not null default now()
);
create index call_reviews_call_idx on public.call_reviews (call_id);

-- Do-not-contact list. Checked on every campaign build.
create table public.suppression (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('phone', 'email', 'domain')),
  value text not null,
  reason text,
  source text not null default 'manual' check (source in ('manual', 'call', 'unsubscribe', 'import')),
  firm text,
  by_id uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (kind, value)
);

-- TPS/CTPS screening log for calling lists kept in HubSpot.
create table public.screenings (
  id uuid primary key default gen_random_uuid(),
  list_id text,
  list_name text not null,
  records int,
  screened_at date not null default current_date,
  note text,
  by_id uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.playbook (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  client_id uuid references public.clients(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'built', 'ready', 'sending', 'paused', 'done')),
  audience jsonb not null default '{}',
  steps jsonb not null default '[]',
  from_name text,
  reply_to text,
  notes text,
  counts jsonb not null default '{}',
  built_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaign_recipients (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  email text not null,
  first_name text,
  last_name text,
  company text,
  job_title text,
  contact_id text,
  company_id text,
  status text not null default 'queued' check (status in ('queued', 'excluded', 'sent', 'replied', 'bounced', 'unsubscribed')),
  reason text,
  step int not null default 0,
  updated_at timestamptz not null default now(),
  unique (campaign_id, email)
);

create table public.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references public.profiles(id) on delete set null,
  action text not null check (length(action) <= 80),
  detail text check (length(detail) <= 400)
);
create index audit_at_idx on public.audit (at desc);

-- ---------- Mirror of HubSpot (written only by the server sync) ----------
create table public.hs_owners (
  id text primary key,
  email text,
  first_name text,
  last_name text,
  archived boolean not null default false,
  synced_at timestamptz not null default now()
);

create table public.hs_calls (
  id text primary key,
  owner_id text,
  ts timestamptz not null,
  title text,
  body text,
  disposition text,
  status text,
  direction text,
  duration_ms int,
  recording_url text,
  to_number text,
  from_number text,
  contact_id text,
  company_id text,
  category text,
  hs_updated_at timestamptz,
  synced_at timestamptz not null default now()
);
create index hs_calls_owner_ts_idx on public.hs_calls (owner_id, ts desc);
create index hs_calls_ts_idx on public.hs_calls (ts desc);
create index hs_calls_contact_idx on public.hs_calls (contact_id);

create table public.hs_contacts (
  id text primary key,
  first_name text,
  last_name text,
  email text,
  phone text,
  mobile text,
  job_title text,
  company_name text,
  company_id text,
  hs_updated_at timestamptz,
  synced_at timestamptz not null default now()
);

create table public.hs_companies (
  id text primary key,
  name text,
  domain text,
  phone text,
  city text,
  employees int,
  industry text,
  hs_updated_at timestamptz,
  synced_at timestamptz not null default now()
);

create table public.hs_deals (
  id text primary key,
  name text,
  stage text,
  stage_label text,
  pipeline text,
  pipeline_label text,
  amount numeric(12,2),
  close_date timestamptz,
  owner_id text,
  hs_updated_at timestamptz,
  synced_at timestamptz not null default now()
);

create table public.hs_lists (
  id text primary key,
  name text not null,
  size int,
  synced_at timestamptz not null default now()
);

create table public.sync_state (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Server-only secrets (HubSpot key, unsubscribe signing key). Not reachable through the API.
create table private.secrets (
  name text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
