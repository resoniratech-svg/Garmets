-- AlterTable
ALTER TABLE "app_settings" ADD COLUMN     "style_fields" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "productions" ADD COLUMN     "bom" JSONB,
ADD COLUMN     "colour" VARCHAR(80),
ADD COLUMN     "size_groups" JSONB;

-- CreateTable
CREATE TABLE "colour_images" (
    "id" TEXT NOT NULL,
    "colour" VARCHAR(80) NOT NULL,
    "colour_normalized" VARCHAR(80) NOT NULL,
    "image_url" VARCHAR(500) NOT NULL,
    "media_asset_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "colour_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "colour_images_colour_normalized_key" ON "colour_images"("colour_normalized");

-- CreateIndex
CREATE INDEX "colour_images_media_asset_id_idx" ON "colour_images"("media_asset_id");

-- AddForeignKey
ALTER TABLE "colour_images" ADD CONSTRAINT "colour_images_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
