-- HU-36: retos diarios de N días (p. ej. plancha 30 días)
-- CreateEnum
CREATE TYPE "DailyEnrollmentStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED');

-- CreateTable
CREATE TABLE "DailyChallenge" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "coverAssetId" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyChallengeDay" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "durationNote" TEXT,
    "imageAssetId" TEXT,

    CONSTRAINT "DailyChallengeDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyChallengeEnrollment" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startedOn" DATE NOT NULL,
    "status" "DailyEnrollmentStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "completedAt" TIMESTAMP(3),
    "abandonedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyChallengeEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyChallengeCompletion" (
    "enrollmentId" TEXT NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyChallengeCompletion_pkey" PRIMARY KEY ("enrollmentId","dayNumber")
);

-- CreateIndex
CREATE INDEX "DailyChallenge_published_idx" ON "DailyChallenge"("published");

-- CreateIndex
CREATE UNIQUE INDEX "DailyChallengeDay_challengeId_dayNumber_key" ON "DailyChallengeDay"("challengeId", "dayNumber");

-- CreateIndex
CREATE INDEX "DailyChallengeEnrollment_userId_status_idx" ON "DailyChallengeEnrollment"("userId", "status");

-- CreateIndex
CREATE INDEX "DailyChallengeEnrollment_challengeId_idx" ON "DailyChallengeEnrollment"("challengeId");

-- AddForeignKey
ALTER TABLE "DailyChallenge" ADD CONSTRAINT "DailyChallenge_coverAssetId_fkey" FOREIGN KEY ("coverAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallenge" ADD CONSTRAINT "DailyChallenge_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallengeDay" ADD CONSTRAINT "DailyChallengeDay_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "DailyChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallengeDay" ADD CONSTRAINT "DailyChallengeDay_imageAssetId_fkey" FOREIGN KEY ("imageAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallengeEnrollment" ADD CONSTRAINT "DailyChallengeEnrollment_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "DailyChallenge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallengeEnrollment" ADD CONSTRAINT "DailyChallengeEnrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyChallengeCompletion" ADD CONSTRAINT "DailyChallengeCompletion_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "DailyChallengeEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- HU-36: una sola participación EN CURSO por usuaria y reto (ver prisma/sql/constraints.sql).
CREATE UNIQUE INDEX "DailyChallengeEnrollment_one_active_key" ON "DailyChallengeEnrollment"("userId","challengeId") WHERE "status" = 'IN_PROGRESS';
