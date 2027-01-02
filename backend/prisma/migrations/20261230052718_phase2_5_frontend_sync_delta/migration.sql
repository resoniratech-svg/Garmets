-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "inwards" ADD COLUMN     "purchase_order_id" TEXT,
ADD COLUMN     "transport_freight" DECIMAL(12,2),
ADD COLUMN     "transport_freight_paid" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "suppliers" ADD COLUMN     "gst_state_code" VARCHAR(10),
ADD COLUMN     "transports" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "transports" ADD COLUMN     "gst_state_code" VARCHAR(10);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "po_no" VARCHAR(60) NOT NULL,
    "po_no_normalized" VARCHAR(60) NOT NULL,
    "po_date" DATE NOT NULL,
    "expected_date" DATE,
    "supplier_id" TEXT,
    "supplier_name" VARCHAR(150) NOT NULL,
    "supplier_location" VARCHAR(150),
    "gst_state_code" VARCHAR(10),
    "transport_id" TEXT,
    "transport_name" VARCHAR(150),
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'ORDERED',
    "notes" VARCHAR(1000),
    "linked_inward_id" TEXT,
    "linked_inward_no" VARCHAR(60),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "fabric_master_id" TEXT,
    "fabric_name" VARCHAR(150) NOT NULL,
    "fabric_name_normalized" VARCHAR(150) NOT NULL,
    "colour" VARCHAR(80),
    "gsm" VARCHAR(40),
    "width" VARCHAR(40),
    "qty" DECIMAL(12,3) NOT NULL,
    "received_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "unit" "Measure" NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "custom_sections" JSONB NOT NULL DEFAULT '[]',
    "section_labels" JSONB NOT NULL DEFAULT '{}',
    "hidden_sections" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_po_no_normalized_key" ON "purchase_orders"("po_no_normalized");

-- CreateIndex
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status");

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_idx" ON "purchase_orders"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_orders_po_date_idx" ON "purchase_orders"("po_date");

-- CreateIndex
CREATE INDEX "purchase_order_items_purchase_order_id_idx" ON "purchase_order_items"("purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_fabric_master_id_idx" ON "purchase_order_items"("fabric_master_id");

-- CreateIndex
CREATE INDEX "inwards_purchase_order_id_idx" ON "inwards"("purchase_order_id");

-- AddForeignKey
ALTER TABLE "inwards" ADD CONSTRAINT "inwards_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_transport_id_fkey" FOREIGN KEY ("transport_id") REFERENCES "transports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_fabric_master_id_fkey" FOREIGN KEY ("fabric_master_id") REFERENCES "fabric_masters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "inwards" ADD CONSTRAINT "chk_inwards_transport_freight_nonneg" CHECK ("transport_freight" IS NULL OR "transport_freight" >= 0);
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_qty_pos" CHECK ("qty" > 0);
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_received_qty_nonneg" CHECK ("received_qty" >= 0);
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "chk_po_items_rate_nonneg" CHECK ("rate" >= 0);
