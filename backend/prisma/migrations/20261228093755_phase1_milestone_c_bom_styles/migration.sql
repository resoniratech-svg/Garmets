-- CreateEnum
CREATE TYPE "BomChargeSection" AS ENUM ('JOB_WORK', 'ADDITIONAL');

-- CreateTable
CREATE TABLE "styles" (
    "id" TEXT NOT NULL,
    "style_name" VARCHAR(150) NOT NULL,
    "style_no" VARCHAR(80) NOT NULL,
    "style_no_normalized" VARCHAR(80) NOT NULL,
    "style_no_revised" VARCHAR(80),
    "product" VARCHAR(120) NOT NULL,
    "product_category" VARCHAR(120),
    "product_category_id" TEXT,
    "product_type_id" TEXT,
    "fit" VARCHAR(80),
    "sleeves" VARCHAR(60),
    "fabric" VARCHAR(150) NOT NULL,
    "fabric_type" VARCHAR(60),
    "fabric_master_id" TEXT,
    "colour" VARCHAR(80),
    "gsm" VARCHAR(40),
    "reed_pick" VARCHAR(60),
    "width" VARCHAR(40),
    "pattern" VARCHAR(150) NOT NULL DEFAULT '',
    "pattern_normalized" VARCHAR(150) NOT NULL DEFAULT '',
    "status" VARCHAR(40) NOT NULL DEFAULT 'Regular',
    "box_mode" VARCHAR(20),
    "fabric_per_piece" DECIMAL(12,3),
    "fabric_per_piece_unit" "Measure",
    "default_method" VARCHAR(20),
    "in_house_per_piece" DECIMAL(12,3),
    "outside_per_piece" DECIMAL(12,3),
    "hidden_fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "custom_fields" JSONB,
    "applicable_units" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "charges" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "styles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "style_size_groups" (
    "id" TEXT NOT NULL,
    "style_id" TEXT NOT NULL,
    "size_master_id" TEXT,
    "label" VARCHAR(80) NOT NULL,
    "sizes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fabric_per_piece" DECIMAL(12,3) NOT NULL,
    "making_rate" DECIMAL(12,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "style_size_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "style_bom_items" (
    "id" TEXT NOT NULL,
    "style_id" TEXT NOT NULL,
    "raw_material_id" TEXT,
    "item" VARCHAR(150) NOT NULL,
    "qty_per_piece" DECIMAL(12,4) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "consume_unit" VARCHAR(40),
    "conversion_factor" DECIMAL(12,4),
    "available_stock" DECIMAL(12,3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "style_bom_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "style_process_charges" (
    "id" TEXT NOT NULL,
    "style_id" TEXT NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "label" VARCHAR(120),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "rate" DECIMAL(12,2) NOT NULL,
    "basis" VARCHAR(30) NOT NULL DEFAULT 'per_piece',
    "done_by" VARCHAR(20) NOT NULL DEFAULT 'own',
    "vendor" VARCHAR(150),
    "effective_date" VARCHAR(20),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "style_process_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_templates" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "style_id" TEXT,
    "style_name" VARCHAR(150),
    "style_no" VARCHAR(80),
    "brand" VARCHAR(120),
    "product_category" VARCHAR(120),
    "product_type" VARCHAR(120),
    "product_category_id" TEXT,
    "product_type_id" TEXT,
    "fabric_type" VARCHAR(60),
    "fabric_master_id" TEXT,
    "fabric_rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_template_materials" (
    "id" TEXT NOT NULL,
    "bom_template_id" TEXT NOT NULL,
    "raw_material_id" TEXT,
    "name" VARCHAR(150) NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(40) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bom_template_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_template_charges" (
    "id" TEXT NOT NULL,
    "bom_template_id" TEXT NOT NULL,
    "charge_section" "BomChargeSection" NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bom_template_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_template_size_rows" (
    "id" TEXT NOT NULL,
    "bom_template_id" TEXT NOT NULL,
    "size_label" VARCHAR(80) NOT NULL,
    "fab_avg" DECIMAL(12,4) NOT NULL,
    "rm_cost" DECIMAL(12,2),
    "abc_amount" DECIMAL(12,2),
    "landing_price" DECIMAL(12,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bom_template_size_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "styles_product_is_active_idx" ON "styles"("product", "is_active");

-- CreateIndex
CREATE INDEX "styles_fabric_idx" ON "styles"("fabric");

-- CreateIndex
CREATE INDEX "styles_is_active_idx" ON "styles"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "styles_style_no_normalized_pattern_normalized_key" ON "styles"("style_no_normalized", "pattern_normalized");

-- CreateIndex
CREATE INDEX "style_size_groups_style_id_sort_order_idx" ON "style_size_groups"("style_id", "sort_order");

-- CreateIndex
CREATE INDEX "style_bom_items_style_id_sort_order_idx" ON "style_bom_items"("style_id", "sort_order");

-- CreateIndex
CREATE INDEX "style_process_charges_style_id_sort_order_idx" ON "style_process_charges"("style_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "bom_templates_name_normalized_key" ON "bom_templates"("name_normalized");

-- CreateIndex
CREATE INDEX "bom_templates_is_active_idx" ON "bom_templates"("is_active");

-- CreateIndex
CREATE INDEX "bom_templates_style_id_idx" ON "bom_templates"("style_id");

-- CreateIndex
CREATE INDEX "bom_template_materials_bom_template_id_sort_order_idx" ON "bom_template_materials"("bom_template_id", "sort_order");

-- CreateIndex
CREATE INDEX "bom_template_charges_bom_template_id_charge_section_sort_or_idx" ON "bom_template_charges"("bom_template_id", "charge_section", "sort_order");

-- CreateIndex
CREATE INDEX "bom_template_size_rows_bom_template_id_sort_order_idx" ON "bom_template_size_rows"("bom_template_id", "sort_order");

-- AddForeignKey
ALTER TABLE "styles" ADD CONSTRAINT "styles_product_category_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "styles" ADD CONSTRAINT "styles_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "product_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "styles" ADD CONSTRAINT "styles_fabric_master_id_fkey" FOREIGN KEY ("fabric_master_id") REFERENCES "fabric_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "style_size_groups" ADD CONSTRAINT "style_size_groups_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "style_size_groups" ADD CONSTRAINT "style_size_groups_size_master_id_fkey" FOREIGN KEY ("size_master_id") REFERENCES "size_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "style_bom_items" ADD CONSTRAINT "style_bom_items_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "style_bom_items" ADD CONSTRAINT "style_bom_items_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "style_process_charges" ADD CONSTRAINT "style_process_charges_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_product_category_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "product_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_fabric_master_id_fkey" FOREIGN KEY ("fabric_master_id") REFERENCES "fabric_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_materials" ADD CONSTRAINT "bom_template_materials_bom_template_id_fkey" FOREIGN KEY ("bom_template_id") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_materials" ADD CONSTRAINT "bom_template_materials_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "raw_materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_charges" ADD CONSTRAINT "bom_template_charges_bom_template_id_fkey" FOREIGN KEY ("bom_template_id") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_size_rows" ADD CONSTRAINT "bom_template_size_rows_bom_template_id_fkey" FOREIGN KEY ("bom_template_id") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Non-negative and positive CHECK constraints for Style and BOM tables
ALTER TABLE "styles" ADD CONSTRAINT "chk_styles_fabric_per_piece_pos" CHECK ("fabric_per_piece" IS NULL OR "fabric_per_piece" >= 0);
ALTER TABLE "styles" ADD CONSTRAINT "chk_styles_in_house_per_piece_pos" CHECK ("in_house_per_piece" IS NULL OR "in_house_per_piece" >= 0);
ALTER TABLE "styles" ADD CONSTRAINT "chk_styles_outside_per_piece_pos" CHECK ("outside_per_piece" IS NULL OR "outside_per_piece" >= 0);
ALTER TABLE "style_size_groups" ADD CONSTRAINT "chk_style_size_groups_fabric_nonneg" CHECK ("fabric_per_piece" >= 0);
ALTER TABLE "style_size_groups" ADD CONSTRAINT "chk_style_size_groups_making_nonneg" CHECK ("making_rate" IS NULL OR "making_rate" >= 0);
ALTER TABLE "style_bom_items" ADD CONSTRAINT "chk_style_bom_items_qty_nonneg" CHECK ("qty_per_piece" >= 0);
ALTER TABLE "style_bom_items" ADD CONSTRAINT "chk_style_bom_items_rate_nonneg" CHECK ("rate" >= 0);
ALTER TABLE "style_bom_items" ADD CONSTRAINT "chk_style_bom_items_conv_pos" CHECK ("conversion_factor" IS NULL OR "conversion_factor" > 0);
ALTER TABLE "style_process_charges" ADD CONSTRAINT "chk_style_process_charges_rate_nonneg" CHECK ("rate" >= 0);
ALTER TABLE "bom_templates" ADD CONSTRAINT "chk_bom_templates_fabric_rate_nonneg" CHECK ("fabric_rate" >= 0);
ALTER TABLE "bom_template_materials" ADD CONSTRAINT "chk_bom_template_materials_qty_nonneg" CHECK ("qty" >= 0);
ALTER TABLE "bom_template_materials" ADD CONSTRAINT "chk_bom_template_materials_rate_nonneg" CHECK ("rate" >= 0);
ALTER TABLE "bom_template_charges" ADD CONSTRAINT "chk_bom_template_charges_qty_nonneg" CHECK ("qty" >= 0);
ALTER TABLE "bom_template_charges" ADD CONSTRAINT "chk_bom_template_charges_rate_nonneg" CHECK ("rate" >= 0);
ALTER TABLE "bom_template_size_rows" ADD CONSTRAINT "chk_bom_template_size_rows_fab_avg_nonneg" CHECK ("fab_avg" >= 0);
ALTER TABLE "bom_template_size_rows" ADD CONSTRAINT "chk_bom_template_size_rows_rm_cost_nonneg" CHECK ("rm_cost" IS NULL OR "rm_cost" >= 0);
ALTER TABLE "bom_template_size_rows" ADD CONSTRAINT "chk_bom_template_size_rows_abc_nonneg" CHECK ("abc_amount" IS NULL OR "abc_amount" >= 0);
ALTER TABLE "bom_template_size_rows" ADD CONSTRAINT "chk_bom_template_size_rows_landing_nonneg" CHECK ("landing_price" IS NULL OR "landing_price" >= 0);
