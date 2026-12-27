CREATE TYPE "public"."knowledge_kind" AS ENUM('resource', 'question', 'guide');--> statement-breakpoint
CREATE TABLE "knowledge_chunks" (
	"id" varchar(120) PRIMARY KEY NOT NULL,
	"item_id" varchar(120) NOT NULL,
	"roles" text[],
	"skills" text[] NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"hash" varchar(64) NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', text), 'B')) STORED NOT NULL,
	"embedding" vector(1024),
	"embedding_model" varchar(120),
	CONSTRAINT "knowledge_chunks_embedding_model" CHECK (("knowledge_chunks"."embedding" is null) = ("knowledge_chunks"."embedding_model" is null))
);
--> statement-breakpoint
CREATE TABLE "knowledge_items" (
	"id" varchar(120) PRIMARY KEY NOT NULL,
	"kind" "knowledge_kind" NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_item_id_knowledge_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."knowledge_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "knowledge_chunks_item_idx" ON "knowledge_chunks" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_search_idx" ON "knowledge_chunks" USING gin ("search");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_embedding_idx" ON "knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops);