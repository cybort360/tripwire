CREATE TABLE "monitor_health" (
	"id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"lease_until" timestamp with time zone NOT NULL,
	"last_attempt" timestamp with time zone,
	"last_success" timestamp with time zone,
	"last_error" text,
	"live_enabled" boolean DEFAULT false NOT NULL
);
