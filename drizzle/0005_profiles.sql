CREATE TYPE "public"."career_status" AS ENUM('student', 'professional');--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"status" "career_status",
	"college" varchar(200),
	"degree" varchar(120),
	"graduation_year" integer,
	"current_title" varchar(120),
	"years_experience" integer,
	"target_roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_locations" text[] DEFAULT '{}'::text[] NOT NULL,
	"onboarding_step" integer DEFAULT 1 NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Carry existing profile values over before the user columns are dropped. Onboarding
-- stays unfinished (step 1), so every existing account confirms its details once.
-- Only "student" maps to a status: "entry" was the default for everyone, so it says nothing.
INSERT INTO "profiles" ("user_id", "status", "college", "graduation_year", "target_roles")
SELECT "id",
	CASE WHEN "experience" = 'student' THEN 'student'::"career_status" END,
	NULLIF(btrim("college"), ''),
	"graduation_year",
	CASE WHEN NULLIF(btrim("target_role"), '') IS NULL THEN '{}'::text[] ELSE ARRAY[btrim("target_role")] END
FROM "user";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "target_role";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "experience";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "college";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "graduation_year";--> statement-breakpoint
DROP TYPE "public"."experience_level";
