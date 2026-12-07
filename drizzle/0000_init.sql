CREATE TABLE "fires" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_id" uuid NOT NULL,
	"market_snapshot" jsonb NOT NULL,
	"tx_signature" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_wallet" text NOT NULL,
	"market_id" text NOT NULL,
	"market_title" text NOT NULL,
	"trigger" jsonb NOT NULL,
	"symbol" text NOT NULL,
	"action" jsonb NOT NULL,
	"status" text DEFAULT 'armed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"wallet" text PRIMARY KEY NOT NULL,
	"delegated" boolean DEFAULT false NOT NULL,
	"subaccount_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fires" ADD CONSTRAINT "fires_rule_id_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_owner_wallet_users_wallet_fk" FOREIGN KEY ("owner_wallet") REFERENCES "public"."users"("wallet") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rules_status_idx" ON "rules" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rules_owner_idx" ON "rules" USING btree ("owner_wallet");