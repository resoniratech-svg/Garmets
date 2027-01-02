-- CreateTable
CREATE TABLE "fabric_masters" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "fabric_type" VARCHAR(60),
    "category" VARCHAR(80),
    "description" VARCHAR(150),
    "supplier_name" VARCHAR(150),
    "supplier_id" TEXT,
    "purchase_unit" "Measure" NOT NULL DEFAULT 'kg',
    "purchase_rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gsm" VARCHAR(40),
    "width" VARCHAR(40),
    "composition" VARCHAR(150),
    "fabric_mode" VARCHAR(60),
    "image_url" VARCHAR(500),
    "media_asset_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fabric_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "raw_materials" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "stock_qty" DECIMAL(12,3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "raw_materials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fabric_masters_name_normalized_key" ON "fabric_masters"("name_normalized");

-- CreateIndex
CREATE INDEX "fabric_masters_is_active_idx" ON "fabric_masters"("is_active");

-- CreateIndex
CREATE INDEX "fabric_masters_supplier_id_idx" ON "fabric_masters"("supplier_id");

-- CreateIndex
CREATE INDEX "fabric_masters_media_asset_id_idx" ON "fabric_masters"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "raw_materials_name_normalized_key" ON "raw_materials"("name_normalized");

-- CreateIndex
CREATE INDEX "raw_materials_is_active_idx" ON "raw_materials"("is_active");

-- AddForeignKey
ALTER TABLE "fabric_masters" ADD CONSTRAINT "fabric_masters_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fabric_masters" ADD CONSTRAINT "fabric_masters_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
