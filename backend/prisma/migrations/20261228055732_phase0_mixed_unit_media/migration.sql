/*
  Warnings:

  - Added the required column `unit` to the `inward_pieces` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "inward_fabrics" ADD COLUMN     "image_url" VARCHAR(500),
ADD COLUMN     "media_asset_id" TEXT;

-- AlterTable (safe backfill of inward_pieces.unit from inwards.bill_unit)
ALTER TABLE "inward_pieces" ADD COLUMN     "code" VARCHAR(60),
ADD COLUMN     "colour" VARCHAR(80),
ADD COLUMN     "lay_qty" DECIMAL(12,3),
ADD COLUMN     "unit" "Measure";

UPDATE "inward_pieces" p
SET "unit" = i."bill_unit"
FROM "inwards" i
WHERE p."inward_id" = i."id";

ALTER TABLE "inward_pieces" ALTER COLUMN "unit" SET NOT NULL;
ALTER TABLE "inward_pieces" ADD CONSTRAINT "chk_inward_pieces_lay_qty_pos" CHECK ("lay_qty" IS NULL OR "lay_qty" > 0);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" TEXT NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "entity_type" VARCHAR(60),
    "entity_id" VARCHAR(64),
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_storage_key_key" ON "media_assets"("storage_key");

-- CreateIndex
CREATE INDEX "media_assets_entity_type_entity_id_idx" ON "media_assets"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "inward_pieces_unit_is_active_is_cancelled_idx" ON "inward_pieces"("unit", "is_active", "is_cancelled");

-- AddForeignKey
ALTER TABLE "inward_fabrics" ADD CONSTRAINT "inward_fabrics_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "media_assets" ADD CONSTRAINT "chk_media_assets_size_pos" CHECK ("size_bytes" > 0);
