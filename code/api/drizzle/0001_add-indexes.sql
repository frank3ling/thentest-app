CREATE INDEX `idx_invariants_status` ON `invariants` (`status`);--> statement-breakpoint
CREATE INDEX `idx_invariants_severity` ON `invariants` (`severity`);--> statement-breakpoint
CREATE INDEX `idx_invariants_last_tested_at` ON `invariants` (`last_tested_at`);--> statement-breakpoint
CREATE INDEX `idx_invariants_created_at` ON `invariants` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_protocol_invariant_id` ON `protocol_entries` (`invariant_id`);--> statement-breakpoint
CREATE INDEX `idx_protocol_tested_at` ON `protocol_entries` (`tested_at`);--> statement-breakpoint
CREATE INDEX `idx_protocol_result` ON `protocol_entries` (`result`);