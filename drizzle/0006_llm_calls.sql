CREATE TYPE "public"."llm_call_status" AS ENUM('ok', 'invalid_output', 'rate_limited', 'timeout', 'model_gone', 'error');--> statement-breakpoint
CREATE TABLE "llm_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"task" varchar(40) NOT NULL,
	"prompt_id" varchar(40) NOT NULL,
	"prompt_version" integer NOT NULL,
	"provider" varchar(32) NOT NULL,
	"model" varchar(120),
	"attempt" integer NOT NULL,
	"status" "llm_call_status" NOT NULL,
	"error_code" varchar(60),
	"latency_ms" integer NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"redactions" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "llm_calls_user_idx" ON "llm_calls" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_created_idx" ON "llm_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_model_idx" ON "llm_calls" USING btree ("model","created_at");