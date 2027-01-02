-- AlterTable
ALTER TABLE "inward_pieces" ADD COLUMN     "pcs_count" INTEGER NOT NULL DEFAULT 1;

-- AddConstraint
ALTER TABLE "inward_pieces" ADD CONSTRAINT "inward_pieces_pcs_count_check" CHECK ("pcs_count" >= 1);

-- AlterTable
ALTER TABLE "purchase_order_items" ADD COLUMN     "image_url" VARCHAR(500),
ADD COLUMN     "media_asset_id" TEXT;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "crossing_transport" VARCHAR(150);

-- CreateIndex
CREATE INDEX "purchase_order_items_media_asset_id_idx" ON "purchase_order_items"("media_asset_id");

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
