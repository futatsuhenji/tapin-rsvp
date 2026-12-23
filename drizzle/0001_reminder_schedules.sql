CREATE TYPE "public"."REMINDER_SCHEDULE_STATUS" AS ENUM('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED');--> statement-breakpoint
CREATE TABLE "reminder_schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"offset_minutes" integer,
	"scheduled_at" timestamp with time zone,
	"message" text,
	"status" "REMINDER_SCHEDULE_STATUS" DEFAULT 'PENDING' NOT NULL,
	"started_at" timestamp with time zone,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "reminder_schedules_timing_check" CHECK (num_nonnulls("reminder_schedules"."offset_minutes", "reminder_schedules"."scheduled_at") = 1)
);
--> statement-breakpoint
ALTER TABLE "reminder_schedules" ADD CONSTRAINT "reminder_schedules_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "reminder_schedules_event_id_idx" ON "reminder_schedules" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "reminder_schedules_status_idx" ON "reminder_schedules" USING btree ("status");