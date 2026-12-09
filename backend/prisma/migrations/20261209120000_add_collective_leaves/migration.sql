-- CreateEnum
CREATE TYPE "CollectiveLeaveAnswer" AS ENUM ('CONFIRMED', 'DECLINED');

-- CreateTable
CREATE TABLE "collective_leaves" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "lastWorkDay" TEXT NOT NULL,
    "defaultReturnDay" TEXT NOT NULL,
    "fallbackDepartureMinutes" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collective_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collective_leave_responses" (
    "id" TEXT NOT NULL,
    "collectiveLeaveId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "answer" "CollectiveLeaveAnswer" NOT NULL,
    "returnDay" TEXT,
    "absencePeriodId" TEXT,
    "respondedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collective_leave_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "collective_leaves_active_idx" ON "collective_leaves"("active");

-- CreateIndex
CREATE UNIQUE INDEX "collective_leave_responses_absencePeriodId_key" ON "collective_leave_responses"("absencePeriodId");

-- CreateIndex
CREATE INDEX "collective_leave_responses_userId_idx" ON "collective_leave_responses"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "collective_leave_responses_collectiveLeaveId_userId_key" ON "collective_leave_responses"("collectiveLeaveId", "userId");

-- AddForeignKey
ALTER TABLE "collective_leaves" ADD CONSTRAINT "collective_leaves_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collective_leave_responses" ADD CONSTRAINT "collective_leave_responses_collectiveLeaveId_fkey" FOREIGN KEY ("collectiveLeaveId") REFERENCES "collective_leaves"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collective_leave_responses" ADD CONSTRAINT "collective_leave_responses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collective_leave_responses" ADD CONSTRAINT "collective_leave_responses_absencePeriodId_fkey" FOREIGN KEY ("absencePeriodId") REFERENCES "user_absence_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

