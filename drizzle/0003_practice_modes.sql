ALTER TABLE "fires" ADD COLUMN "details" jsonb;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "mode" text DEFAULT 'live' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "practice" jsonb;