-- Milestone B.1: Non-negative CHECK constraints for confirmed non-negative numeric fields
ALTER TABLE "fabric_masters"
  ADD CONSTRAINT "chk_fabric_masters_purchase_rate_nonneg" CHECK ("purchase_rate" >= 0);

ALTER TABLE "raw_materials"
  ADD CONSTRAINT "chk_raw_materials_rate_nonneg" CHECK ("rate" >= 0);

ALTER TABLE "raw_materials"
  ADD CONSTRAINT "chk_raw_materials_stock_qty_nonneg" CHECK ("stock_qty" IS NULL OR "stock_qty" >= 0);

ALTER TABLE "transports"
  ADD CONSTRAINT "chk_transports_charge_per_kg_nonneg" CHECK ("charge_per_kg" IS NULL OR "charge_per_kg" >= 0);

ALTER TABLE "transports"
  ADD CONSTRAINT "chk_transports_fixed_parcel_rate_nonneg" CHECK ("fixed_parcel_rate" IS NULL OR "fixed_parcel_rate" >= 0);
