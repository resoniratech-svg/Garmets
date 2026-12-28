-- =============================================================================
-- Garments ERP — Complete Supabase (PostgreSQL) Schema
-- Recommended Supabase Project / Database Name: garments-erp
-- Run this entire script once in: Supabase Dashboard -> SQL Editor -> New Query
-- =============================================================================

-- 1. Singleton Counters (Next Inward, Production, Issue numbers & schema version)
create table if not exists public.app_counters (
  id integer primary key check (id = 1),
  next_inward integer not null default 1522,
  next_production integer not null default 1,
  next_issue integer not null default 100,
  next_po integer not null default 1,
  version integer not null default 7,
  updated_at timestamptz not null default now()
);

insert into public.app_counters (id, next_inward, next_production, next_issue, next_po, version)
values (1, 1522, 1, 100, 1, 7)
on conflict (id) do nothing;

-- 2. Inwards (Fabric Purchases & Balance Returns)
create table if not exists public.inwards (
  id text primary key,
  no text not null,
  kind text not null default 'inward' check (kind in ('inward', 'balanceReturn')),
  production_id text,
  cutting_entry_id text,
  grd text not null,
  date text not null,
  supplier text not null,
  supplier_location text,
  transport text,
  transport_freight numeric(14,2),
  transport_freight_paid boolean not null default false,
  lr_no text,
  lot integer,
  bill_no text not null default '',
  bill_date text not null default '',
  bill_amount numeric(14,2) not null default 0,
  bill_unit text not null default 'kg' check (bill_unit in ('kg', 'm')),
  bill_qty numeric(14,3) not null default 0,
  legacy_fabric text,
  legacy_measure text,
  legacy_rate numeric(14,2),
  legacy_location text,
  legacy_booking_date text,
  legacy_bags text,
  created_at text not null default to_char(now(), 'YYYY-MM-DD"T"HH24:MI'),
  updated_at timestamptz not null default now()
);
create index if not exists idx_inwards_grd on public.inwards (grd desc);
create index if not exists idx_inwards_kind on public.inwards (kind);
create index if not exists idx_inwards_supplier on public.inwards (supplier);

-- 3. Inward Fabrics (Particulars / Cloths inside an Inward)
create table if not exists public.inward_fabrics (
  id text primary key,
  inward_id text not null references public.inwards(id) on delete cascade,
  name text not null,
  price numeric(14,2) not null default 0,
  colour text,
  gsm text,
  width text,
  image text,
  updated_at timestamptz not null default now()
);
create index if not exists idx_inward_fabrics_inward on public.inward_fabrics (inward_id);

-- 4. Pieces (Rolls / Lumps inside an Inward)
create table if not exists public.pieces (
  id text primary key,
  inward_id text not null references public.inwards(id) on delete cascade,
  fabric_id text not null references public.inward_fabrics(id) on delete cascade,
  code text,
  sno integer not null,
  type text not null check (type in ('Lump', 'Roll')),
  qty numeric(14,3) not null default 0,
  unit text check (unit in ('kg', 'm')),
  used_qty numeric(14,3) not null default 0,
  rate numeric(14,2) not null default 0,
  colour text,
  parcel_no text,
  lay_qty numeric(14,3),
  alt_qty numeric(14,3),
  alt_measure text check (alt_measure in ('kg', 'm')),
  remarks text,
  used_in text,
  source jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists idx_pieces_inward on public.pieces (inward_id);
create index if not exists idx_pieces_fabric on public.pieces (fabric_id);

-- 5. Product Master — Styles & Designs
create table if not exists public.styles (
  id text primary key,
  style_name text not null default '',
  style_no text not null default '',
  style_no_revised text not null default '',
  product text not null default '',
  sleeves text not null default '',
  fabric text not null default '',
  colour text,
  gsm text,
  width text,
  pattern text not null default '',
  status text not null default 'Regular',
  box_mode text,
  hidden_fields jsonb not null default '[]'::jsonb,
  custom_fields jsonb not null default '[]'::jsonb,
  fabric_per_piece numeric(14,4),
  fabric_per_piece_unit text check (fabric_per_piece_unit in ('kg', 'm')),
  default_method text check (default_method in ('inHouse', 'outside')),
  in_house_per_piece numeric(14,4),
  outside_per_piece numeric(14,4),
  size_groups jsonb not null default '[]'::jsonb,
  applicable_units jsonb not null default '[]'::jsonb,
  bom jsonb not null default '[]'::jsonb,
  charges jsonb not null default '{}'::jsonb,
  process_charges jsonb not null default '[]'::jsonb,
  created_at text not null default to_char(now(), 'YYYY-MM-DD"T"HH24:MI'),
  updated_at timestamptz not null default now()
);
create index if not exists idx_styles_product on public.styles (product);
create index if not exists idx_styles_style_no on public.styles (style_no);

-- 6. Raw Material Inventory
create table if not exists public.raw_materials (
  id text primary key,
  name text not null,
  unit text not null default 'pcs',
  rate numeric(14,2) not null default 0,
  stock_qty numeric(14,3),
  updated_at timestamptz not null default now()
);

-- 7. Vendor / Job Worker Rate Card
create table if not exists public.vendor_rates (
  id text primary key,
  vendor text not null,
  charge_key text not null,
  label text,
  rate numeric(14,2) not null default 0,
  basis text not null default 'per_piece',
  style text,
  product text,
  updated_at timestamptz not null default now()
);
create index if not exists idx_vendor_rates_vendor on public.vendor_rates (vendor);

-- 8. Reusable Colour / Cloth Swatch Images
create table if not exists public.colour_images (
  colour_key text primary key,
  image_url text not null,
  updated_at timestamptz not null default now()
);

-- 9. Masters — Product Master Config (Singleton)
create table if not exists public.product_config (
  id integer primary key check (id = 1),
  style_fields jsonb not null default '[]'::jsonb,
  categories jsonb not null default '[]'::jsonb,
  sizes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 10. Masters — Suppliers
create table if not exists public.suppliers (
  id text primary key,
  name text not null,
  mobile text not null default '',
  category text not null default '',
  address text not null default '',
  city text not null default '',
  pin_no text not null default '',
  state text not null default '',
  gst_no text not null default '',
  gst_state_code text not null default '',
  transport_name text not null default '',
  crossing_transport text not null default '',
  transports jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 11. Masters — Customers
create table if not exists public.customers (
  id text primary key,
  name text not null,
  mobile text not null default '',
  address text not null default '',
  city text not null default '',
  gst_no text not null default '',
  state text not null default '',
  transport text not null default '',
  crossing_transport text not null default '',
  updated_at timestamptz not null default now()
);

-- 12. Masters — Job Units
create table if not exists public.job_units (
  id text primary key,
  code text not null default '',
  unit_name text not null,
  worker_name text not null default '',
  mobile text not null default '',
  address text not null default '',
  city text not null default '',
  gst_no text not null default '',
  work_types jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 13. Masters — Transports
create table if not exists public.transports (
  id text primary key,
  name text not null,
  code text not null default '',
  address text not null default '',
  city text not null default '',
  gst_no text not null default '',
  gst_state_code text not null default '',
  transport_type text not null default '',
  contact_person text not null default '',
  mobile text not null default '',
  booking_location text not null default '',
  delivery_location text not null default '',
  crossing_delivery text not null default '',
  charge_per_kg text not null default '',
  fixed_parcel_rate text not null default '',
  updated_at timestamptz not null default now()
);

-- 14. Masters — Fabric Catalog Specs
create table if not exists public.fabric_masters (
  id text primary key,
  name text not null,
  fabric_type text not null default '',
  category text not null default '',
  description text not null default '',
  supplier_name text not null default '',
  purchase_unit text not null default 'kgs',
  purchase_rate numeric(14,2) not null default 0,
  gsm text not null default '',
  width text not null default '',
  composition text not null default '',
  fabric_mode text not null default '',
  image text,
  updated_at timestamptz not null default now()
);

-- 15. Masters — BOM Templates
create table if not exists public.bom_templates (
  id text primary key,
  name text not null,
  style_name text not null default '',
  style_no text not null default '',
  brand text not null default '',
  product_category text not null default '',
  product_type text not null default '',
  fabric_type text not null default '',
  fabric_rate numeric(14,2) not null default 0,
  materials jsonb not null default '[]'::jsonb,
  job_work_charges jsonb not null default '[]'::jsonb,
  additional_charges jsonb not null default '[]'::jsonb,
  size_prices jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 16. Production Orders
create table if not exists public.productions (
  id text primary key,
  no text not null,
  mi_id text not null,
  created_at text not null default to_char(now(), 'YYYY-MM-DD"T"HH24:MI'),
  production_type text check (production_type in ('woven', 'knitted')),
  manufacturing_method text check (manufacturing_method in ('inHouse', 'outside')),
  colour text,
  size_groups jsonb not null default '[]'::jsonb,
  measure text not null default 'kg' check (measure in ('kg', 'm')),
  takes jsonb not null default '[]'::jsonb,
  piece_refs jsonb,
  style jsonb not null default '{}'::jsonb,
  bom jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  current_unit text,
  closed_at text,
  slip jsonb,
  order_qty integer,
  fabric_per_piece numeric(14,4),
  charges jsonb not null default '{}'::jsonb,
  process_charges jsonb not null default '[]'::jsonb,
  balance_returns jsonb not null default '[]'::jsonb,
  notes_format_version integer,
  cuttings jsonb not null default '[]'::jsonb,
  issues jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists idx_productions_no on public.productions (no);
create index if not exists idx_productions_current_unit on public.productions (current_unit);
create index if not exists idx_productions_closed_at on public.productions (closed_at);

-- 18. People (In-house & Outside workers by section)
create table if not exists public.people (
  id text primary key,
  name text not null,
  type text not null default 'inhouse' check (type in ('inhouse', 'outside')),
  sections jsonb not null default '[]'::jsonb,
  phone text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists idx_people_active on public.people (active);

-- 17. Cutting Entries (Independent cuttings per Production Order)
create table if not exists public.cutting_entries (
  id text primary key,
  production_id text not null references public.productions(id) on delete cascade,
  sort_order integer not null default 0,
  name text not null,
  created_at text not null default to_char(now(), 'YYYY-MM-DD"T"HH24:MI'),
  measure text not null default 'kg' check (measure in ('kg', 'm')),
  production_type text check (production_type in ('woven', 'knitted')),
  manufacturing_method text not null default 'inHouse' check (manufacturing_method in ('inHouse', 'outside')),
  takes jsonb not null default '[]'::jsonb,
  style jsonb not null default '{}'::jsonb,
  product_category text,
  product_type text,
  colours jsonb not null default '[]'::jsonb,
  size_plan jsonb not null default '[]'::jsonb,
  lay_marking_grid jsonb not null default '[]'::jsonb,
  colour_lay_avgs jsonb not null default '{}'::jsonb,
  assigned_master text,
  assignment_history jsonb not null default '[]'::jsonb,
  owner_instructions text,
  cutting_notes text,
  status text check (status in ('draft', 'assigned', 'in_progress', 'completed', 'reconciliation_pending', 'approved')),
  applicable_units jsonb not null default '[]'::jsonb,
  is_end_bits_task boolean not null default false,
  end_bits_source jsonb,
  department_assignments jsonb not null default '[]'::jsonb,
  conditional_routes jsonb not null default '[]'::jsonb,
  bom jsonb not null default '[]'::jsonb,
  charges jsonb not null default '{}'::jsonb,
  process_charges jsonb not null default '[]'::jsonb,
  cutting_form jsonb,
  cutting_status text check (cutting_status in ('pending', 'submitted', 'confirmed')),
  cutting_submitted_at text,
  cutting_confirmed_at text,
  balance_returns jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists idx_cutting_entries_production on public.cutting_entries (production_id, sort_order);
create index if not exists idx_cutting_entries_master on public.cutting_entries (assigned_master);

-- 19. Purchase Orders (Purchase Master)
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

-- 20. App Settings (Singleton: custom sections, section labels & hidden sections)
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

-- =============================================================================
-- Row Level Security (RLS)
-- Enabled on every table.
-- NOTE: Because the app currently uses a role-selector screen (no password auth),
-- these policies allow full access via the publishable anon key for DEV/INTERNAL use.
-- BEFORE exposing publicly on the internet, enable Supabase Auth and replace
-- `using (true)` with `auth.uid() is not null` (or role-based policies).
-- =============================================================================
do $$
declare
  t text;
  tables text[] := array[
    'app_counters', 'inwards', 'inward_fabrics', 'pieces', 'styles',
    'raw_materials', 'vendor_rates', 'colour_images', 'product_config',
    'suppliers', 'customers', 'job_units', 'transports', 'fabric_masters',
    'bom_templates', 'productions', 'cutting_entries', 'people',
    'purchase_orders', 'app_settings'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists "garments_app_access" on public.%I;', t);
    execute format(
      'create policy "garments_app_access" on public.%I for all to anon, authenticated using (true) with check (true);',
      t
    );
  end loop;
end $$;
