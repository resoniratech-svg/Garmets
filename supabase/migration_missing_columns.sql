-- =============================================================================
-- Garments ERP — Migration for Newly Added Fields & Tables
-- Safe to run on your existing live Supabase database (idempotent).
-- Run once in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- 1. app_counters: Purchase Order sequence number
alter table public.app_counters
  add column if not exists next_po integer not null default 1;

-- 2. inwards: Transport Freight amount + payment status (Yes/No)
alter table public.inwards
  add column if not exists transport_freight numeric(14,2),
  add column if not exists transport_freight_paid boolean not null default false;

-- 3. suppliers: GST State Code + Multiple Linked Transports
alter table public.suppliers
  add column if not exists gst_state_code text not null default '',
  add column if not exists transports jsonb not null default '[]'::jsonb;

-- 4. transports: GST State Code
alter table public.transports
  add column if not exists gst_state_code text not null default '';

-- (Note: job_units intentionally has NO gst_state_code column.)

-- 5. purchase_orders: Purchase Master (Purchase Orders table)
create table if not exists public.purchase_orders (
  id text primary key,
  po_no text not null,
  po_date text not null default '',
  expected_date text,
  supplier_id text,
  supplier_name text not null default '',
  supplier_location text,
  gst_state_code text not null default '',
  transport_id text,
  transport_name text,
  status text not null default 'Draft'
    check (status in ('Draft', 'Ordered', 'Partially Received', 'Received', 'Cancelled')),
  notes text,
  linked_inward_id text,
  linked_inward_no text,
  items jsonb not null default '[]'::jsonb,
  created_at text not null default to_char(now(), 'YYYY-MM-DD"T"HH24:MI'),
  updated_at timestamptz not null default now()
);

create index if not exists idx_purchase_orders_po_no on public.purchase_orders (po_no);
create index if not exists idx_purchase_orders_supplier on public.purchase_orders (supplier_name);
create index if not exists idx_purchase_orders_status on public.purchase_orders (status);

-- 6. app_settings: Dynamic Custom Sections, Section Label Overrides & Hidden Sections
create table if not exists public.app_settings (
  id integer primary key check (id = 1),
  custom_sections jsonb not null default '[]'::jsonb,
  section_labels jsonb not null default '{}'::jsonb,
  hidden_sections jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;

-- 7. Row Level Security policies matching existing tables
do $$
declare
  t text;
  new_tables text[] := array['purchase_orders', 'app_settings'];
begin
  foreach t in array new_tables loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists "garments_app_access" on public.%I;', t);
    execute format(
      'create policy "garments_app_access" on public.%I for all to anon, authenticated using (true) with check (true);',
      t
    );
  end loop;
end $$;

-- 8. Refresh PostgREST API schema cache immediately
notify pgrst, 'reload schema';
