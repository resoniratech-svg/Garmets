-- AlterTable
ALTER TABLE "productions" ADD COLUMN     "slip_settings" JSONB;

-- CreateTable
CREATE TABLE "production_balance_returns" (
    "id" TEXT NOT NULL,
    "production_id" TEXT NOT NULL,
    "inward_id" TEXT NOT NULL,
    "piece_id" TEXT NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "piece_type" "PieceType" NOT NULL DEFAULT 'Lump',
    "returned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" UUID NOT NULL,

    CONSTRAINT "production_balance_returns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "production_balance_returns_production_id_returned_at_idx" ON "production_balance_returns"("production_id", "returned_at");

-- CreateIndex
CREATE INDEX "production_balance_returns_inward_id_idx" ON "production_balance_returns"("inward_id");

-- CreateIndex
CREATE INDEX "production_balance_returns_piece_id_inward_id_idx" ON "production_balance_returns"("piece_id", "inward_id");

-- AddForeignKey
ALTER TABLE "inwards" ADD CONSTRAINT "inwards_production_id_fkey" FOREIGN KEY ("production_id") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "production_balance_returns_production_id_fkey" FOREIGN KEY ("production_id") REFERENCES "productions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "production_balance_returns_inward_id_fkey" FOREIGN KEY ("inward_id") REFERENCES "inwards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "production_balance_returns_piece_id_inward_id_fkey" FOREIGN KEY ("piece_id", "inward_id") REFERENCES "inward_pieces"("id", "inward_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "production_balance_returns_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "chk_production_balance_returns_qty_pos" CHECK ("qty" > 0);
ALTER TABLE "production_balance_returns" ADD CONSTRAINT "chk_production_balance_returns_rate_nonneg" CHECK ("rate" >= 0);
