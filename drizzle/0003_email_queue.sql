ALTER TABLE `email_log` ADD `attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `email_log` ADD `next_attempt_at` integer;--> statement-breakpoint
CREATE INDEX `email_log_next` ON `email_log` (`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `email_log_created` ON `email_log` (`created_at`);