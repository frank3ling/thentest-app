CREATE TABLE `invariant_labels` (
	`invariant_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_labels_key_value` ON `invariant_labels` (`key`,`value`);--> statement-breakpoint
CREATE INDEX `idx_labels_invariant_id` ON `invariant_labels` (`invariant_id`);--> statement-breakpoint
CREATE TABLE `invariants` (
	`id` text PRIMARY KEY NOT NULL,
	`display_id` integer NOT NULL,
	`title` text NOT NULL,
	`statement` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`severity` text NOT NULL,
	`origin` text,
	`precondition` text,
	`assertion` text NOT NULL,
	`failure_indicator` text NOT NULL,
	`verification_hint` text,
	`notes` text,
	`last_tested_at` text,
	`last_result` text,
	`last_success_at` text,
	`status_history` text,
	`created_by` text NOT NULL,
	`updated_by` text,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invariants_display_id_unique` ON `invariants` (`display_id`);--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `password_resets_token_hash_unique` ON `password_resets` (`token_hash`);--> statement-breakpoint
CREATE TABLE `protocol_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`invariant_id` text NOT NULL,
	`result` text NOT NULL,
	`tested_at` text NOT NULL,
	`created_by` text NOT NULL,
	`source` text NOT NULL,
	`agent` text,
	`session_id` text,
	`release` text,
	`notes` text,
	`context` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `system_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`token_suffix` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `system_tokens_token_hash_unique` ON `system_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`is_initial_admin` integer DEFAULT false NOT NULL,
	`user_status` text DEFAULT 'active' NOT NULL,
	`failed_login_attempts` integer DEFAULT 0 NOT NULL,
	`failed_login_window_start` text,
	`locked_until` text,
	`last_login_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);