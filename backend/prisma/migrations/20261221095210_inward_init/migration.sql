-- CreateEnum
CREATE TYPE "Measure" AS ENUM ('kg', 'm');

-- CreateEnum
CREATE TYPE "PieceType" AS ENUM ('Lump', 'Roll');

-- CreateEnum
CREATE TYPE "InwardKind" AS ENUM ('purchase', 'balanceReturn');

-- CreateEnum
CREATE TYPE "InwardStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('INWARD_RECEIPT', 'INWARD_ADJUSTMENT', 'INWARD_CANCELLATION', 'PRODUCTION_ALLOCATION', 'PRODUCTION_RETURN');

-- CreateTable
CREATE TABLE "inwards" (
    "id" TEXT NOT NULL,
    "no" VARCHAR(60) NOT NULL,
    "no_normalized" VARCHAR(60) NOT NULL,
    "grd" DATE NOT NULL,
    "supplier" VARCHAR(150) NOT NULL,
    "supplier_normalized" VARCHAR(150) NOT NULL,
    "supplier_location" VARCHAR(150),
    "transport" VARCHAR(150),
    "lr_no" VARCHAR(80),
    "lot" INTEGER,
    "bill_no" VARCHAR(80),
    "bill_no_normalized" VARCHAR(80),
    "bill_date" DATE,
    "bill_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "bill_unit" "Measure" NOT NULL,
    "bill_qty" DECIMAL(12,3) NOT NULL,
    "kind" "InwardKind" NOT NULL DEFAULT 'purchase',
    "status" "InwardStatus" NOT NULL DEFAULT 'ACTIVE',
    "production_id" VARCHAR(64),
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inwards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inward_fabrics" (
    "id" TEXT NOT NULL,
    "inward_id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "colour" VARCHAR(80),
    "gsm" VARCHAR(40),
    "width" VARCHAR(40),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inward_fabrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inward_pieces" (
    "id" TEXT NOT NULL,
    "inward_id" TEXT NOT NULL,
    "fabric_id" TEXT NOT NULL,
    "sno" INTEGER NOT NULL,
    "type" "PieceType" NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "used_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "rate" DECIMAL(12,2) NOT NULL,
    "parcel_no" VARCHAR(80),
    "alt_qty" DECIMAL(12,3),
    "alt_measure" "Measure",
    "remarks" VARCHAR(250),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inward_pieces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "inward_id" TEXT NOT NULL,
    "piece_id" TEXT NOT NULL,
    "movement_type" "StockMovementType" NOT NULL,
    "stock_key" VARCHAR(200) NOT NULL,
    "measure" "Measure" NOT NULL,
    "qty_delta" DECIMAL(12,3) NOT NULL,
    "unit_rate" DECIMAL(12,2) NOT NULL,
    "previous_rate" DECIMAL(12,2),
    "reference_no" VARCHAR(60) NOT NULL,
    "note" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inwards_no_normalized_key" ON "inwards"("no_normalized");

-- CreateIndex
CREATE INDEX "inwards_grd_idx" ON "inwards"("grd");

-- CreateIndex
CREATE INDEX "inwards_status_grd_idx" ON "inwards"("status", "grd");

-- CreateIndex
CREATE INDEX "inwards_supplier_normalized_idx" ON "inwards"("supplier_normalized");

-- CreateIndex
CREATE INDEX "inward_fabrics_inward_id_is_active_idx" ON "inward_fabrics"("inward_id", "is_active");

-- CreateIndex
CREATE INDEX "inward_fabrics_name_normalized_idx" ON "inward_fabrics"("name_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "inward_fabrics_id_inward_id_key" ON "inward_fabrics"("id", "inward_id");

-- CreateIndex
CREATE INDEX "inward_pieces_inward_id_fabric_id_idx" ON "inward_pieces"("inward_id", "fabric_id");

-- CreateIndex
CREATE INDEX "inward_pieces_is_active_is_cancelled_used_qty_idx" ON "inward_pieces"("is_active", "is_cancelled", "used_qty");

-- CreateIndex
CREATE UNIQUE INDEX "inward_pieces_id_inward_id_key" ON "inward_pieces"("id", "inward_id");

-- CreateIndex
CREATE INDEX "stock_movements_stock_key_created_at_idx" ON "stock_movements"("stock_key", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_inward_id_idx" ON "stock_movements"("inward_id");

-- CreateIndex
CREATE INDEX "stock_movements_piece_id_inward_id_idx" ON "stock_movements"("piece_id", "inward_id");

-- AddForeignKey
ALTER TABLE "inwards" ADD CONSTRAINT "inwards_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inwards" ADD CONSTRAINT "inwards_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inwards" ADD CONSTRAINT "inwards_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inward_fabrics" ADD CONSTRAINT "inward_fabrics_inward_id_fkey" FOREIGN KEY ("inward_id") REFERENCES "inwards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inward_pieces" ADD CONSTRAINT "inward_pieces_inward_id_fkey" FOREIGN KEY ("inward_id") REFERENCES "inwards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inward_pieces" ADD CONSTRAINT "inward_pieces_fabric_id_inward_id_fkey" FOREIGN KEY ("fabric_id", "inward_id") REFERENCES "inward_fabrics"("id", "inward_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_inward_id_fkey" FOREIGN KEY ("inward_id") REFERENCES "inwards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_piece_id_inward_id_fkey" FOREIGN KEY ("piece_id", "inward_id") REFERENCES "inward_pieces"("id", "inward_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom partial unique indexes
CREATE UNIQUE INDEX "uq_inwards_active_supplier_bill"
  ON "inwards" ("supplier_normalized", "bill_no_normalized")
  WHERE "status" = 'ACTIVE' AND "bill_no_normalized" IS NOT NULL;

CREATE UNIQUE INDEX "uq_inward_pieces_active_sno"
  ON "inward_pieces" ("inward_id", "sno")
  WHERE "is_active" = true;

-- Custom CHECK constraints
ALTER TABLE "inwards"
  ADD CONSTRAINT "chk_inwards_bill_qty_pos" CHECK ("bill_qty" > 0),
  ADD CONSTRAINT "chk_inwards_bill_amount_nonneg" CHECK ("bill_amount" >= 0),
  ADD CONSTRAINT "chk_inwards_lot_pos" CHECK ("lot" IS NULL OR "lot" > 0);

ALTER TABLE "inward_fabrics"
  ADD CONSTRAINT "chk_inward_fabrics_price_nonneg" CHECK ("price" >= 0);

ALTER TABLE "inward_pieces"
  ADD CONSTRAINT "chk_inward_pieces_qty_pos" CHECK ("qty" > 0),
  ADD CONSTRAINT "chk_inward_pieces_used_bounds" CHECK ("used_qty" >= 0 AND "used_qty" <= "qty"),
  ADD CONSTRAINT "chk_inward_pieces_rate_nonneg" CHECK ("rate" >= 0);

-- Append-only ledger protection on stock_movements
CREATE OR REPLACE FUNCTION "prevent_stock_movement_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW
  EXECUTE FUNCTION "prevent_stock_movement_mutation"();
