DROP TABLE "system_logs" CASCADE;--> statement-breakpoint
ALTER TABLE "system_tokens" ADD COLUMN "previous_token_hash" text;--> statement-breakpoint
ALTER TABLE "system_tokens" ADD COLUMN "previous_token_suffix" text;--> statement-breakpoint
ALTER TABLE "system_tokens" ADD COLUMN "previous_expires_at" text;--> statement-breakpoint
ALTER TABLE "system_tokens" ADD COLUMN "last_used_at" text;