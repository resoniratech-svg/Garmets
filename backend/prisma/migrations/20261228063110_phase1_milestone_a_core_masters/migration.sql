-- CreateTable
CREATE TABLE "product_categories" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_normalized" VARCHAR(120) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_types" (
    "id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "name_normalized" VARCHAR(120) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "size_masters" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "name_normalized" VARCHAR(40) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "size_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transports" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "code" VARCHAR(60),
    "address" VARCHAR(300),
    "city" VARCHAR(100),
    "gst_no" VARCHAR(30),
    "transport_type" VARCHAR(60),
    "contact_person" VARCHAR(120),
    "mobile" VARCHAR(30),
    "booking_location" VARCHAR(150),
    "delivery_location" VARCHAR(150),
    "crossing_delivery" VARCHAR(150),
    "charge_per_kg" DECIMAL(12,2),
    "fixed_parcel_rate" DECIMAL(12,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "mobile" VARCHAR(30),
    "category" VARCHAR(80),
    "address" VARCHAR(300),
    "city" VARCHAR(100),
    "pin_no" VARCHAR(20),
    "state" VARCHAR(80),
    "gst_no" VARCHAR(30),
    "transport_name" VARCHAR(150),
    "crossing_transport" VARCHAR(150),
    "transport_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "name_normalized" VARCHAR(150) NOT NULL,
    "mobile" VARCHAR(30),
    "address" VARCHAR(300),
    "city" VARCHAR(100),
    "gst_no" VARCHAR(30),
    "state" VARCHAR(80),
    "transport_name" VARCHAR(150),
    "crossing_transport" VARCHAR(150),
    "transport_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_work_units" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(60),
    "unit_name" VARCHAR(150) NOT NULL,
    "unit_name_normalized" VARCHAR(150) NOT NULL,
    "worker_name" VARCHAR(150),
    "mobile" VARCHAR(30),
    "address" VARCHAR(300),
    "city" VARCHAR(100),
    "gst_no" VARCHAR(30),
    "work_types" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_work_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_name_normalized_key" ON "product_categories"("name_normalized");

-- CreateIndex
CREATE INDEX "product_categories_is_active_sort_order_idx" ON "product_categories"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "product_types_category_id_is_active_sort_order_idx" ON "product_types"("category_id", "is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "product_types_category_id_name_normalized_key" ON "product_types"("category_id", "name_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "size_masters_name_normalized_key" ON "size_masters"("name_normalized");

-- CreateIndex
CREATE INDEX "size_masters_is_active_sort_order_idx" ON "size_masters"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "transports_code_key" ON "transports"("code");

-- CreateIndex
CREATE INDEX "transports_name_normalized_idx" ON "transports"("name_normalized");

-- CreateIndex
CREATE INDEX "transports_is_active_idx" ON "transports"("is_active");

-- CreateIndex
CREATE INDEX "suppliers_name_normalized_idx" ON "suppliers"("name_normalized");

-- CreateIndex
CREATE INDEX "suppliers_is_active_idx" ON "suppliers"("is_active");

-- CreateIndex
CREATE INDEX "customers_name_normalized_idx" ON "customers"("name_normalized");

-- CreateIndex
CREATE INDEX "customers_is_active_idx" ON "customers"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "job_work_units_code_key" ON "job_work_units"("code");

-- CreateIndex
CREATE INDEX "job_work_units_unit_name_normalized_idx" ON "job_work_units"("unit_name_normalized");

-- CreateIndex
CREATE INDEX "job_work_units_is_active_idx" ON "job_work_units"("is_active");

-- AddForeignKey
ALTER TABLE "product_types" ADD CONSTRAINT "product_types_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_transport_id_fkey" FOREIGN KEY ("transport_id") REFERENCES "transports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_transport_id_fkey" FOREIGN KEY ("transport_id") REFERENCES "transports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
