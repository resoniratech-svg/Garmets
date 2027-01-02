-- CreateEnum
CREATE TYPE "ProductionPersonType" AS ENUM ('inhouse', 'outside');

-- CreateTable
CREATE TABLE "production_people" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "type" "ProductionPersonType" NOT NULL DEFAULT 'outside',
    "sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "phone" VARCHAR(30),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "employee_profile_id" UUID,
    "job_work_unit_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_rates" (
    "id" TEXT NOT NULL,
    "vendor" VARCHAR(150) NOT NULL,
    "vendor_normalized" VARCHAR(150) NOT NULL,
    "charge_key" VARCHAR(60) NOT NULL,
    "charge_key_normalized" VARCHAR(60) NOT NULL,
    "label" VARCHAR(120),
    "rate" DECIMAL(12,2) NOT NULL,
    "basis" VARCHAR(30) NOT NULL DEFAULT 'per_piece',
    "style" VARCHAR(80),
    "style_normalized" VARCHAR(80) NOT NULL DEFAULT '',
    "product" VARCHAR(120),
    "product_normalized" VARCHAR(120) NOT NULL DEFAULT '',
    "person_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "production_people_name_normalized_key" ON "production_people"("name_normalized");

-- CreateIndex
CREATE INDEX "production_people_active_idx" ON "production_people"("active");

-- CreateIndex
CREATE INDEX "production_people_type_active_idx" ON "production_people"("type", "active");

-- CreateIndex
CREATE INDEX "production_people_employee_profile_id_idx" ON "production_people"("employee_profile_id");

-- CreateIndex
CREATE INDEX "production_people_job_work_unit_id_idx" ON "production_people"("job_work_unit_id");

-- CreateIndex
CREATE INDEX "vendor_rates_is_active_idx" ON "vendor_rates"("is_active");

-- CreateIndex
CREATE INDEX "vendor_rates_charge_key_normalized_idx" ON "vendor_rates"("charge_key_normalized");

-- CreateIndex
CREATE INDEX "vendor_rates_person_id_idx" ON "vendor_rates"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_rates_vendor_normalized_charge_key_normalized_style__key" ON "vendor_rates"("vendor_normalized", "charge_key_normalized", "style_normalized", "product_normalized");

-- AddForeignKey
ALTER TABLE "production_people" ADD CONSTRAINT "production_people_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_people" ADD CONSTRAINT "production_people_job_work_unit_id_fkey" FOREIGN KEY ("job_work_unit_id") REFERENCES "job_work_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_rates" ADD CONSTRAINT "vendor_rates_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "production_people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "vendor_rates" ADD CONSTRAINT "chk_vendor_rates_rate_nonneg" CHECK ("rate" >= 0);
