CREATE TABLE `event_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`kind` text NOT NULL,
	`event_date` text,
	`place` text DEFAULT '' NOT NULL,
	`people` integer,
	`message` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `event_requests_status` ON `event_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `event_requests_customer` ON `event_requests` (`customer_id`);--> statement-breakpoint
ALTER TABLE `email_log` ADD `event_request_id` text REFERENCES event_requests(id) ON DELETE set null;