# Supabase Setup Guide — Garments ERP

## 1. Recommended Database / Project Name

- **Project Name:** `garments-erp`
- **Database Name:** `postgres` *(Supabase's default managed PostgreSQL database inside the `garments-erp` project)*
- **Recommended Region:** Choose the closest region to your users (e.g., **South Asia / Mumbai `ap-south-1`**).

---

## 2. Create the Project & Database

1. Go to [https://supabase.com/dashboard](https://supabase.com/dashboard) and sign in.
2. Click **New project**.
3. Fill in:
   - **Name:** `garments-erp`
   - **Database Password:** Generate a strong password and store it safely.
   - **Region:** Closest to your factory/office (e.g., Mumbai `ap-south-1`).
4. Click **Create new project** and wait ~1 minute for provisioning.

---

## 3. Create All 18 Tables, Columns, Indexes & RLS Policies

1. In your `garments-erp` dashboard, open **SQL Editor → New query**.
2. Copy the **entire** contents of [`supabase/schema.sql`](supabase/schema.sql) and paste it into the SQL Editor.
3. Click **Run** (`Cmd/Ctrl + Enter`).
4. Open **Table Editor** — verify all **18 tables** appear:
   1. `app_counters` — singleton ID counters (`next_inward`, `next_production`, `next_issue`, `version`)
   2. `inwards` — fabric purchase bills & balance returns
   3. `inward_fabrics` — fabrics/cloths per inward (including `image`)
   4. `pieces` — individual rolls/lumps linked to `inwards` and `inward_fabrics`
   5. `styles` — Product Master styles, BOM & process charges
   6. `raw_materials` — trims & raw material inventory
   7. `vendor_rates` — job worker / vendor rate card
   8. `colour_images` — reusable cloth swatch images
   9. `product_config` — categories, garment types, style fields & sizes
   10. `suppliers` — Supplier Master
   11. `customers` — Customer Master
   12. `job_units` — Job Unit Master
   13. `transports` — Transport Master
   14. `fabric_masters` — Fabric Master catalog specs
   15. `bom_templates` — BOM Master templates (Shirts, Sportswear, etc.)
   16. `productions` — Production Orders (includes `notes_format_version`, `cuttings`, `issues`)
   17. `cutting_entries` — independent cutting entries per production (`lay_marking_grid`, `colour_lay_avgs`, `assigned_master`, `department_assignments`, `conditional_routes`, `end_bits_source`, etc.)
   18. `people` — in-house and outside workers by section

---

## 4. Connect This Project Locally

1. In Supabase Dashboard, go to **Project Settings → API** (or **Connect**).
2. Copy:
   - **Project URL** (`https://<ref>.supabase.co`)
   - **anon / publishable key**
3. Create a `.env` file in the project root (copy from `.env.example`):

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

   > `.env` is already added to `.gitignore` — never commit it to Git.

4. Restart the dev server (`npm run dev`).
5. On first launch:
   - If your Supabase tables are empty, the app **automatically pushes** your current local data (including `KNR1521/26-27`, cloth swatches, Masters & BOM templates) into Supabase.
   - Once Supabase has data, subsequent launches **pull from Supabase** and auto-sync every edit in the background.
   - Check the sidebar footer: it changes from **`Local DB only`** → **`Supabase Synced`** (green dot).

---

## 5. Configure Netlify Deployment

In **Netlify Dashboard → Site configuration → Environment variables**, add the same two variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Then trigger a redeploy (or push to `main`).

---

## 6. Security Note Before Public Launch

`supabase/schema.sql` enables Row Level Security (RLS) on all 18 tables with a **dev/internal policy** (`using (true)`) because the app currently uses a role-selector login screen without passwords. Before exposing this app on the public internet:
1. Enable **Supabase Auth** (email/password or phone OTP).
2. Replace `using (true) with check (true)` policies in SQL Editor with authenticated policies such as `using (auth.uid() is not null) with check (auth.uid() is not null)` (or role-based policies per section/owner).
