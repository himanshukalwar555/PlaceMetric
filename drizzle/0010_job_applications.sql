CREATE TYPE "public"."application_status" AS ENUM('saved', 'applied', 'interviewing', 'offer', 'rejected');--> statement-breakpoint
CREATE TABLE "job_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"status" "application_status" DEFAULT 'saved' NOT NULL,
	"notes" text,
	"applied_at" timestamp with time zone,
	"title" varchar(200) NOT NULL,
	"company" varchar(200) NOT NULL,
	"city" varchar(40),
	"redirect_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_applications_user_job_unique" UNIQUE("user_id","job_id")
);
--> statement-breakpoint
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_applications_job_idx" ON "job_applications" USING btree ("job_id");--> statement-breakpoint
-- Saved jobs become applications with the status "saved", with the details of the listing at this moment.
INSERT INTO "job_applications" ("user_id", "job_id", "status", "title", "company", "city", "redirect_url", "created_at", "updated_at")
SELECT "saved_jobs"."user_id", "saved_jobs"."job_id", 'saved', "jobs"."title", "jobs"."company", "jobs"."city", "jobs"."redirect_url", "saved_jobs"."created_at", "saved_jobs"."created_at"
FROM "saved_jobs" INNER JOIN "jobs" ON "jobs"."id" = "saved_jobs"."job_id";--> statement-breakpoint
DROP TABLE "saved_jobs" CASCADE;