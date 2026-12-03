-- CreateTable
CREATE TABLE "supervisor_cost_centers" (
    "id" TEXT NOT NULL,
    "unit" "UnitType" NOT NULL,
    "cardNumber" TEXT NOT NULL,
    "costCenterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supervisor_cost_centers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supervisor_cost_centers_costCenterId_idx" ON "supervisor_cost_centers"("costCenterId");

-- CreateIndex
CREATE UNIQUE INDEX "supervisor_cost_centers_unit_cardNumber_costCenterId_key" ON "supervisor_cost_centers"("unit", "cardNumber", "costCenterId");

-- AddForeignKey
ALTER TABLE "supervisor_cost_centers" ADD CONSTRAINT "supervisor_cost_centers_costCenterId_fkey" FOREIGN KEY ("costCenterId") REFERENCES "cost_centers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
