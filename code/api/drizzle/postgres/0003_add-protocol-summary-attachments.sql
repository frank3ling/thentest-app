ALTER TABLE "protocol_entries" ADD COLUMN "summary" text;
--> statement-breakpoint
ALTER TABLE "protocol_entries" ADD COLUMN "attachments" jsonb;
