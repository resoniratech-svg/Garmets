-- CreateEnum
CREATE TYPE "CuttingStatus" AS ENUM ('notSent', 'sent', 'received', 'submitted', 'confirmed', 'sentBack');

-- CreateTable
CREATE TABLE "production_cuttings" (
    "id" TEXT NOT NULL,
    "production_id" TEXT NOT NULL,
    "no" INTEGER NOT NULL,
    "is_end_bits" BOOLEAN NOT NULL DEFAULT false,
    "colour" VARCHAR(80) NOT NULL DEFAULT '',
    "style_id" TEXT,
    "style_snapshot" JSONB NOT NULL DEFAULT '{}',
    "size_grid" JSONB NOT NULL DEFAULT '[]',
    "size_groups" JSONB,
    "lay_marking_avg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "fabric_to_use" DECIMAL(12,3),
    "bom" JSONB NOT NULL DEFAULT '[]',
    "charges" JSONB NOT NULL DEFAULT '{}',
    "person_id" TEXT,
    "status" "CuttingStatus" NOT NULL DEFAULT 'notSent',
    "form" JSONB,
    "send_back_note" VARCHAR(1000),
    "sent_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_cuttings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cutting_notes" (
    "id" TEXT NOT NULL,
    "cutting_id" TEXT NOT NULL,
    "text" VARCHAR(2000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cutting_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "production_cuttings_production_id_status_idx" ON "production_cuttings"("production_id", "status");

-- CreateIndex
CREATE INDEX "production_cuttings_person_id_idx" ON "production_cuttings"("person_id");

-- CreateIndex
CREATE INDEX "production_cuttings_style_id_idx" ON "production_cuttings"("style_id");

-- CreateIndex
CREATE UNIQUE INDEX "production_cuttings_production_id_no_key" ON "production_cuttings"("production_id", "no");

-- CreateIndex
CREATE INDEX "cutting_notes_cutting_id_created_at_idx" ON "cutting_notes"("cutting_id", "created_at");

-- AddForeignKey
ALTER TABLE "production_cuttings" ADD CONSTRAINT "production_cuttings_production_id_fkey" FOREIGN KEY ("production_id") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cuttings" ADD CONSTRAINT "production_cuttings_style_id_fkey" FOREIGN KEY ("style_id") REFERENCES "styles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cuttings" ADD CONSTRAINT "production_cuttings_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "production_people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_notes" ADD CONSTRAINT "cutting_notes_cutting_id_fkey" FOREIGN KEY ("cutting_id") REFERENCES "production_cuttings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_notes" ADD CONSTRAINT "cutting_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_notes" ADD CONSTRAINT "cutting_notes_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "production_cuttings" ADD CONSTRAINT "chk_production_cuttings_no_pos" CHECK ("no" > 0);
ALTER TABLE "production_cuttings" ADD CONSTRAINT "chk_production_cuttings_lay_avg_nonneg" CHECK ("lay_marking_avg" >= 0);
ALTER TABLE "production_cuttings" ADD CONSTRAINT "chk_production_cuttings_fabric_to_use_nonneg" CHECK ("fabric_to_use" IS NULL OR "fabric_to_use" >= 0);
