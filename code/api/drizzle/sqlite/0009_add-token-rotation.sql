ALTER TABLE `system_tokens` ADD `previous_token_hash` text;
--> statement-breakpoint
ALTER TABLE `system_tokens` ADD `previous_token_suffix` text;
--> statement-breakpoint
ALTER TABLE `system_tokens` ADD `previous_expires_at` text;
--> statement-breakpoint
ALTER TABLE `system_tokens` ADD `last_used_at` text;
