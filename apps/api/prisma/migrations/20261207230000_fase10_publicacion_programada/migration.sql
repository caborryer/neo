-- HU-35: publicación programada de clases (se evalúa al leer, sin tareas programadas)
-- AlterTable
ALTER TABLE "Workout" ADD COLUMN "publishAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Workout_publishAt_idx" ON "Workout"("publishAt");
