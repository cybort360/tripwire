CREATE TABLE "used_signatures" (
	"signature" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
