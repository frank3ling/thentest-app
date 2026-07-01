CREATE TABLE "invariant_labels" (
	"invariant_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invariants" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"statement" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"severity" text NOT NULL,
	"precondition" text,
	"assertion" text NOT NULL,
	"failure_indicator" text NOT NULL,
	"reference_url" text NOT NULL,
	"verification_hint" text,
	"last_tested_at" text,
	"last_result" text,
	"last_success_at" text,
	"created_by" text NOT NULL,
	"updated_by" text,
	"source" text DEFAULT 'human' NOT NULL,
	"created_at" text NOT NULL,
	"updated_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "password_resets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" text NOT NULL,
	"used_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "password_resets_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "protocol_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"invariant_id" text NOT NULL,
	"result" text NOT NULL,
	"summary" text,
	"attachments" jsonb,
	"tested_at" text NOT NULL,
	"created_by" text NOT NULL,
	"source" text DEFAULT 'human' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "protocol_labels" (
	"protocol_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_email" text NOT NULL,
	"target_id" text,
	"target_label" text,
	"meta" jsonb,
	"ip_address" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_suffix" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" text,
	"revoked_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "system_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"is_initial_admin" boolean DEFAULT false NOT NULL,
	"user_status" text DEFAULT 'active' NOT NULL,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"failed_login_window_start" text,
	"locked_until" text,
	"last_login_at" text,
	"created_at" text NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "invariant_labels" ADD CONSTRAINT "invariant_labels_invariant_id_invariants_id_fk" FOREIGN KEY ("invariant_id") REFERENCES "public"."invariants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_entries" ADD CONSTRAINT "protocol_entries_invariant_id_invariants_id_fk" FOREIGN KEY ("invariant_id") REFERENCES "public"."invariants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protocol_labels" ADD CONSTRAINT "protocol_labels_protocol_id_protocol_entries_id_fk" FOREIGN KEY ("protocol_id") REFERENCES "public"."protocol_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_labels_key_value" ON "invariant_labels" USING btree ("key","value");--> statement-breakpoint
CREATE INDEX "idx_labels_invariant_id" ON "invariant_labels" USING btree ("invariant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_labels_unique" ON "invariant_labels" USING btree ("invariant_id","key");--> statement-breakpoint
CREATE INDEX "idx_invariants_status" ON "invariants" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_invariants_severity" ON "invariants" USING btree ("severity");--> statement-breakpoint
CREATE INDEX "idx_invariants_last_tested_at" ON "invariants" USING btree ("last_tested_at");--> statement-breakpoint
CREATE INDEX "idx_invariants_created_at" ON "invariants" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_invariants_updated_at" ON "invariants" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_protocol_invariant_id" ON "protocol_entries" USING btree ("invariant_id");--> statement-breakpoint
CREATE INDEX "idx_protocol_tested_at" ON "protocol_entries" USING btree ("tested_at");--> statement-breakpoint
CREATE INDEX "idx_protocol_result" ON "protocol_entries" USING btree ("result");--> statement-breakpoint
CREATE INDEX "idx_protocol_labels_key_value" ON "protocol_labels" USING btree ("key","value");--> statement-breakpoint
CREATE INDEX "idx_protocol_labels_protocol_id" ON "protocol_labels" USING btree ("protocol_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_protocol_labels_unique" ON "protocol_labels" USING btree ("protocol_id","key");--> statement-breakpoint
CREATE INDEX "idx_system_logs_created_at" ON "system_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_system_logs_action" ON "system_logs" USING btree ("action");