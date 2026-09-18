CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`action` text NOT NULL,
	`target_type` text,
	`target_id` text,
	`summary` text,
	`meta` text,
	`ip_address` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `cables` (
	`id` text PRIMARY KEY NOT NULL,
	`a_port_id` text NOT NULL,
	`b_port_id` text NOT NULL,
	`medium` text DEFAULT 'cat6' NOT NULL,
	`length_cm` integer,
	`color_hex` text,
	`negotiated_speed_mbps` integer,
	`label` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`a_port_id`) REFERENCES `ports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`b_port_id`) REFERENCES `ports`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `cables_a_idx` ON `cables` (`a_port_id`);--> statement-breakpoint
CREATE INDEX `cables_b_idx` ON `cables` (`b_port_id`);--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`rack_id` text,
	`parent_device_id` text,
	`catalog_model_id` text,
	`type_slug` text DEFAULT 'generic' NOT NULL,
	`name` text NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`mount_style` text DEFAULT 'rackmount' NOT NULL,
	`u_start` integer,
	`u_height` integer DEFAULT 1 NOT NULL,
	`face` text DEFAULT 'both' NOT NULL,
	`width_fraction` text DEFAULT 'full' NOT NULL,
	`surface_x` real,
	`surface_y` real,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`power_idle_w` real,
	`power_max_w` real,
	`hostname` text DEFAULT '' NOT NULL,
	`primary_ip` text DEFAULT '' NOT NULL,
	`mac_address` text DEFAULT '' NOT NULL,
	`management_url` text DEFAULT '' NOT NULL,
	`serial_number` text DEFAULT '' NOT NULL,
	`asset_tag` text DEFAULT '' NOT NULL,
	`firmware_version` text DEFAULT '' NOT NULL,
	`purchased_at` integer,
	`price_cents` integer,
	`warranty_until` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`specs` text NOT NULL,
	`notes_markdown` text DEFAULT '' NOT NULL,
	`private_notes` text DEFAULT '' NOT NULL,
	`image_id` text,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`rack_id`) REFERENCES `racks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`image_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `devices_rack_idx` ON `devices` (`rack_id`);--> statement-breakpoint
CREATE INDEX `devices_parent_idx` ON `devices` (`parent_device_id`);--> statement-breakpoint
CREATE INDEX `devices_type_idx` ON `devices` (`type_slug`);--> statement-breakpoint
CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`alt_text` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `media_sha_idx` ON `media` (`sha256`);--> statement-breakpoint
CREATE TABLE `pages` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`body_markdown` text DEFAULT '' NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`show_in_nav` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pages_slug_idx` ON `pages` (`slug`);--> statement-breakpoint
CREATE TABLE `ports` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`label` text NOT NULL,
	`kind` text DEFAULT 'rj45' NOT NULL,
	`speed_mbps` integer,
	`poe` text DEFAULT 'none' NOT NULL,
	`face` text DEFAULT 'rear' NOT NULL,
	`index` integer DEFAULT 0 NOT NULL,
	`group_label` text DEFAULT '' NOT NULL,
	`is_uplink` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ports_device_idx` ON `ports` (`device_id`);--> statement-breakpoint
CREATE TABLE `racks` (
	`id` text PRIMARY KEY NOT NULL,
	`zone_id` text,
	`name` text NOT NULL,
	`form_factor` text DEFAULT '19in' NOT NULL,
	`u_height` integer DEFAULT 42 NOT NULL,
	`u_numbering` text DEFAULT 'bottom-up' NOT NULL,
	`hole_type` text DEFAULT 'square' NOT NULL,
	`mounting_hardware` text DEFAULT 'cagenut' NOT NULL,
	`width_mm` real,
	`depth_mm` real,
	`purpose_markdown` text DEFAULT '' NOT NULL,
	`image_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`zone_id`) REFERENCES `zones`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`image_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `racks_zone_idx` ON `racks` (`zone_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`last_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`user_agent` text,
	`ip_address` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_idx` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `settings` (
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
	`public_policy` text NOT NULL,
	`energy_cost_per_kwh` real DEFAULT 0.15 NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`setup_complete` integer DEFAULT false NOT NULL,
	`demo_seeded` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`summary_markdown` text DEFAULT '' NOT NULL,
	`payload` text NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `snapshots_occurred_idx` ON `snapshots` (`occurred_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`password_salt` text NOT NULL,
	`totp_secret` text,
	`totp_enabled` integer DEFAULT false NOT NULL,
	`totp_last_step` integer,
	`recovery_codes` text DEFAULT '[]' NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`last_login_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_idx` ON `users` (`username`);--> statement-breakpoint
CREATE TABLE `wan_links` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`provider` text DEFAULT '' NOT NULL,
	`medium` text DEFAULT 'fiber-os2' NOT NULL,
	`down_mbps` integer,
	`up_mbps` integer,
	`static_ip` integer DEFAULT false NOT NULL,
	`monthly_cost_cents` integer,
	`handoff_port_id` text,
	`notes` text DEFAULT '' NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`handoff_port_id`) REFERENCES `ports`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `workloads` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`parent_workload_id` text,
	`kind` text DEFAULT 'service' NOT NULL,
	`name` text NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`version` text DEFAULT '' NOT NULL,
	`role` text DEFAULT '' NOT NULL,
	`vcpu` integer,
	`ram_mb` integer,
	`disk_gb` real,
	`url` text DEFAULT '' NOT NULL,
	`notes_markdown` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_public` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `workloads_device_idx` ON `workloads` (`device_id`);--> statement-breakpoint
CREATE INDEX `workloads_parent_idx` ON `workloads` (`parent_workload_id`);--> statement-breakpoint
CREATE TABLE `zones` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
