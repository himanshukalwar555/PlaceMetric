CREATE TYPE "public"."job_source" AS ENUM('jsearch', 'greenhouse', 'lever', 'ashby', 'demo');--> statement-breakpoint
CREATE TYPE "public"."job_sync_status" AS ENUM('running', 'ok', 'failed');--> statement-breakpoint
CREATE TABLE "job_sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "job_source" NOT NULL,
	"status" "job_sync_status" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"queries" integer DEFAULT 0 NOT NULL,
	"fetched" integer DEFAULT 0 NOT NULL,
	"inserted" integer DEFAULT 0 NOT NULL,
	"updated" integer DEFAULT 0 NOT NULL,
	"error" text
);--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "mode" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "experience_min" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "experience_min" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "source" "job_source";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "role" varchar(120);--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "city" varchar(40);--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "salary_is_estimate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "publisher" varchar(200);--> statement-breakpoint
ALTER TABLE "jobs" RENAME COLUMN "apply_url" TO "redirect_url";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- No sync has run yet, so any existing listing is one of the demo jobs of a local database (Neon has none).
-- An unknown title gets no role, and the migration then stops at SET NOT NULL below.
UPDATE "jobs" SET
	"source" = 'demo',
	"source_id" = "jobs"."id"::text,
	"publisher" = "jobs"."company",
	"role" = "demo"."role",
	"city" = "demo"."city",
	"dedupe_key" = concat_ws('|', "words"."company", "words"."title", lower("demo"."city"))
FROM (SELECT "id",
		btrim(regexp_replace(lower("company"), '[^[:alnum:]+#]+', ' ', 'g')) AS "company",
		btrim(regexp_replace(lower("title"), '[^[:alnum:]+#]+', ' ', 'g')) AS "title"
	FROM "jobs") AS "words",
	(VALUES
		('Software Engineer I (Backend)', 'Backend Engineer', 'Bengaluru'),
		('Frontend Engineer', 'Frontend Engineer', 'Remote'),
		('Data Analyst Intern', 'Data Analyst', 'Pune'),
		('Machine Learning Engineer', 'Machine Learning Engineer', 'Hyderabad'),
		('Full-Stack Developer', 'Full-Stack Engineer', 'Mumbai'),
		('DevOps Engineer', 'DevOps Engineer', 'Chennai'),
		('Associate Product Manager', 'Product Manager', 'Bengaluru'),
		('Flutter Developer Intern', 'Mobile Developer', 'Remote'),
		('Data Scientist', 'Data Scientist', 'Delhi NCR'),
		('Product Designer', 'Product Designer', 'Bengaluru')
	) AS "demo" ("title", "role", "city")
WHERE "words"."id" = "jobs"."id" AND "demo"."title" = "jobs"."title";--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "source" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "source_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "dedupe_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "publisher" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "job_sync_runs_source_idx" ON "job_sync_runs" USING btree ("source","started_at");--> statement-breakpoint
CREATE INDEX "jobs_dedupe_idx" ON "jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "jobs_role_city_idx" ON "jobs" USING btree ("role","city","posted_at");--> statement-breakpoint
CREATE INDEX "jobs_active_idx" ON "jobs" USING btree ("is_active","posted_at");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_source_unique" UNIQUE("source","source_id");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_redirect_url_https" CHECK ("jobs"."source" = 'demo' or ("jobs"."redirect_url" is not null and "jobs"."redirect_url" like 'https://%'));