ALTER TABLE "fires" ADD COLUMN "state" text DEFAULT 'expired' NOT NULL;--> statement-breakpoint
ALTER TABLE "fires" ADD COLUMN "last_valid_block_height" text;--> statement-breakpoint
ALTER TABLE "rules" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "fires_rule_unique" ON "fires" USING btree ("rule_id");
--> statement-breakpoint
UPDATE "fires" SET "state" = CASE
  WHEN "details"->>'mode' = 'practice' AND "details"->'fill' IS NOT NULL THEN 'simulated'
  WHEN "details"->>'mode' = 'alert' THEN 'alert'
  WHEN "error" IS NOT NULL AND "error" ~* 'not confirmed|confirmation|timeout' THEN 'unconfirmed'
  WHEN "error" IS NOT NULL THEN 'rejected'
  WHEN "tx_signature" IS NOT NULL THEN 'confirmed'
  ELSE 'expired' END;
--> statement-breakpoint
UPDATE "rules" SET "status" = 'unconfirmed' WHERE "status" = 'firing' AND "claimed_at" IS NULL;

--> statement-breakpoint
UPDATE "rules" SET "status" = 'unconfirmed' WHERE "id" IN (SELECT "rule_id" FROM "fires" WHERE "state" = 'unconfirmed');
