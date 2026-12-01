-- F-API-178: foreign keys and indexes that schema.ts declares but 0000 never created.
-- libsql runs migrations with PRAGMA foreign_keys=off, so dropping a referenced table here
-- cascades nothing (protocol_labels keeps its rows). Rows are copied, never removed —
-- except password resets of users that no longer exist (INV-AUTH-006, F-API-173).
CREATE TABLE `__new_protocol_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`invariant_id` text NOT NULL,
	`result` text NOT NULL,
	`tested_at` text NOT NULL,
	`created_by` text NOT NULL,
	`source` text DEFAULT 'human' NOT NULL,
	`agent` text,
	`session_id` text,
	`release` text,
	`notes` text,
	`context` text,
	`created_at` text NOT NULL,
	`summary` text,
	`attachments` text,
	FOREIGN KEY (`invariant_id`) REFERENCES `invariants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_protocol_entries` (`id`, `invariant_id`, `result`, `tested_at`, `created_by`, `source`, `agent`, `session_id`, `release`, `notes`, `context`, `created_at`, `summary`, `attachments`)
SELECT `id`, `invariant_id`, `result`, `tested_at`, `created_by`, `source`, `agent`, `session_id`, `release`, `notes`, `context`, `created_at`, `summary`, `attachments` FROM `protocol_entries`;
--> statement-breakpoint
DROP TABLE `protocol_entries`;
--> statement-breakpoint
ALTER TABLE `__new_protocol_entries` RENAME TO `protocol_entries`;
--> statement-breakpoint
CREATE INDEX `idx_protocol_invariant_id` ON `protocol_entries` (`invariant_id`);
--> statement-breakpoint
CREATE INDEX `idx_protocol_tested_at` ON `protocol_entries` (`tested_at`);
--> statement-breakpoint
CREATE INDEX `idx_protocol_result` ON `protocol_entries` (`result`);
--> statement-breakpoint
CREATE TABLE `__new_invariant_labels` (
	`invariant_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	FOREIGN KEY (`invariant_id`) REFERENCES `invariants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- The service replaces labels per key, so duplicates should not exist; if one does, the first
-- row wins so that the unique index below can be created.
INSERT OR IGNORE INTO `__new_invariant_labels` (`invariant_id`, `key`, `value`)
SELECT `invariant_id`, `key`, `value` FROM `invariant_labels`
WHERE rowid IN (SELECT min(rowid) FROM `invariant_labels` GROUP BY `invariant_id`, `key`);
--> statement-breakpoint
DROP TABLE `invariant_labels`;
--> statement-breakpoint
ALTER TABLE `__new_invariant_labels` RENAME TO `invariant_labels`;
--> statement-breakpoint
CREATE INDEX `idx_labels_key_value` ON `invariant_labels` (`key`,`value`);
--> statement-breakpoint
CREATE INDEX `idx_labels_invariant_id` ON `invariant_labels` (`invariant_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_labels_unique` ON `invariant_labels` (`invariant_id`,`key`);
--> statement-breakpoint
CREATE TABLE `__new_password_resets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_password_resets` (`id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`)
SELECT `id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at` FROM `password_resets`
WHERE `user_id` IN (SELECT `id` FROM `users`);
--> statement-breakpoint
DROP TABLE `password_resets`;
--> statement-breakpoint
ALTER TABLE `__new_password_resets` RENAME TO `password_resets`;
--> statement-breakpoint
CREATE UNIQUE INDEX `password_resets_token_hash_unique` ON `password_resets` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `idx_invariants_updated_at` ON `invariants` (`updated_at`);
