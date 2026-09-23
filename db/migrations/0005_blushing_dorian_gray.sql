PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`site_title` text DEFAULT 'V-Rack' NOT NULL,
	`owner_name` text DEFAULT '' NOT NULL,
	`tagline` text DEFAULT '' NOT NULL,
	`project_url` text DEFAULT '' NOT NULL,
	`owner_url` text DEFAULT '' NOT NULL,
	`default_theme` text DEFAULT 'dark' NOT NULL,
	`kiosk_enabled` integer DEFAULT true NOT NULL,
	`kiosk_dwell_ms` integer DEFAULT 6000 NOT NULL,
	`kiosk_idle_ms` integer DEFAULT 60000 NOT NULL,
	`topology_export_enabled` integer DEFAULT false NOT NULL,
	`public_policy` text NOT NULL,
	`energy_cost_per_kwh` real DEFAULT 0.15 NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`setup_complete` integer DEFAULT false NOT NULL,
	`demo_seeded` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_settings`("id", "site_title", "owner_name", "tagline", "project_url", "owner_url", "default_theme", "kiosk_enabled", "kiosk_dwell_ms", "kiosk_idle_ms", "topology_export_enabled", "public_policy", "energy_cost_per_kwh", "currency", "setup_complete", "demo_seeded", "created_at", "updated_at") SELECT "id", "site_title", "owner_name", "tagline", "project_url", "owner_url", "default_theme", "kiosk_enabled", "kiosk_dwell_ms", "kiosk_idle_ms", "topology_export_enabled", "public_policy", "energy_cost_per_kwh", "currency", "setup_complete", "demo_seeded", "created_at", "updated_at" FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
-- The column arrived one migration ago defaulting to true, which set it on
-- every row that already existed. That default was wrong: a network diagram
-- travels much further than the page it came from, so offering the download
-- is the hoster's call to make rather than one they have to find and undo.
--
-- The rebuild above only changes what a *new* row gets, so the rows written
-- under the old default are turned off here too. Safe to do bluntly: 0004 is
-- unreleased, so the only rows this can reach were set by the default rather
-- than by anybody choosing.
UPDATE `settings` SET `topology_export_enabled` = false;
