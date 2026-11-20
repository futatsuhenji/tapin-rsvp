-- AlterTable
ALTER TABLE "attendances" ADD COLUMN     "delivery_error" TEXT,
ADD COLUMN     "delivery_failed_at" TIMESTAMPTZ;
