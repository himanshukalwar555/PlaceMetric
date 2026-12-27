CREATE TABLE "market_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week" date NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" "job_source" NOT NULL,
	"company" varchar(200) NOT NULL,
	"role" varchar(120) NOT NULL,
	"city" varchar(40),
	"openings" integer NOT NULL,
	"skills" jsonb NOT NULL,
	CONSTRAINT "market_snapshots_unique" UNIQUE NULLS NOT DISTINCT("week","source","company","role","city")
);
