-- CreateEnum
CREATE TYPE "ProductionType" AS ENUM ('woven', 'knitted');

-- CreateEnum
CREATE TYPE "ManufacturingMethod" AS ENUM ('inHouse', 'outside');

-- CreateTable
CREATE TABLE "productions" (
    "id" TEXT NOT NULL,
    "no" VARCHAR(60) NOT NULL,
    "no_normalized" VARCHAR(60) NOT NULL,
    "mi_id" VARCHAR(40) NOT NULL,
    "production_type" "ProductionType" NOT NULL,
    "manufacturing_method" "ManufacturingMethod" NOT NULL DEFAULT 'inHouse',
    "measure" "Measure" NOT NULL,
    "fabric_name" VARCHAR(150) NOT NULL,
    "fabric_name_normalized" VARCHAR(150) NOT NULL,
    "style_id" TEXT,
    "style_snapshot" JSONB NOT NULL DEFAULT '{}',
    "notes" VARCHAR(1000),
    "charges" JSONB NOT NULL DEFAULT '{}',
    "process_charges" JSONB,
    "notes_format_version" INTEGER NOT NULL DEFAULT 2,
    "closed_at" TIMESTAMP(3),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_takes" (
    "id" TEXT NOT NULL,
    "production_id" TEXT NOT NULL,
    "inward_id" TEXT NOT NULL,
    "piece_id" TEXT NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "production_takes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "productions_no_normalized_key" ON "productions"("no_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "productions_mi_id_key" ON "productions"("mi_id");

-- CreateIndex
CREATE INDEX "productions_measure_closed_at_idx" ON "productions"("measure", "closed_at");

-- CreateIndex
CREATE INDEX "productions_production_type_closed_at_idx" ON "productions"("production_type", "closed_at");

-- CreateIndex
CREATE INDEX "productions_fabric_name_normalized_idx" ON "productions"("fabric_name_normalized");

-- CreateIndex
CREATE INDEX "productions_created_at_idx" ON "productions"("created_at");

-- CreateIndex
CREATE INDEX "production_takes_production_id_idx" ON "production_takes"("production_id");

-- CreateIndex
CREATE INDEX "production_takes_inward_id_idx" ON "production_takes"("inward_id");

-- CreateIndex
CREATE INDEX "production_takes_piece_id_inward_id_idx" ON "production_takes"("piece_id", "inward_id");

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productions" ADD CONSTRAINT "productions_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_takes" ADD CONSTRAINT "production_takes_production_id_fkey" FOREIGN KEY ("production_id") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_takes" ADD CONSTRAINT "production_takes_inward_id_fkey" FOREIGN KEY ("inward_id") REFERENCES "inwards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_takes" ADD CONSTRAINT "production_takes_piece_id_inward_id_fkey" FOREIGN KEY ("piece_id", "inward_id") REFERENCES "inward_pieces"("id", "inward_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "productions" ADD CONSTRAINT "chk_productions_v2" CHECK ("notes_format_version" = 2);
ALTER TABLE "production_takes" ADD CONSTRAINT "chk_production_takes_qty_pos" CHECK ("qty" > 0);
ALTER TABLE "production_takes" ADD CONSTRAINT "chk_production_takes_rate_nonneg" CHECK ("rate" >= 0);
