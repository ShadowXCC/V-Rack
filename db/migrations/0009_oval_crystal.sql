-- A cable records what is fitted at each end and the settings its type
-- carries. Existing cables plug straight in and have no settings yet.
ALTER TABLE `cables` ADD `a_adapter` text;--> statement-breakpoint
ALTER TABLE `cables` ADD `b_adapter` text;--> statement-breakpoint
ALTER TABLE `cables` ADD `details` text DEFAULT '{}' NOT NULL;