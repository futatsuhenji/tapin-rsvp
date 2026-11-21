-- CreateTable
CREATE TABLE "attendance_histories" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "attendance" "ATTENDANCE_TYPE",
    "comment" TEXT,
    "source" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_histories_event_id_user_id_created_at_idx" ON "attendance_histories"("event_id", "user_id", "created_at");

-- AddForeignKey
ALTER TABLE "attendance_histories" ADD CONSTRAINT "attendance_histories_event_id_user_id_fkey" FOREIGN KEY ("event_id", "user_id") REFERENCES "attendances"("event_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
