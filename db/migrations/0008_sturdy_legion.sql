-- What a rack is, not only what shape it is: who made it, which model, how
-- the frame is built, and when it was bought and for how much.
--
-- Every column is either empty or null for an existing rack. Nothing is
-- guessed from the form factor — a 19" rack could be any of the three frame
-- styles, and a wrong answer is worse than none.
ALTER TABLE `racks` ADD `vendor` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `racks` ADD `model` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `racks` ADD `frame_style` text;--> statement-breakpoint
ALTER TABLE `racks` ADD `purchased_at` integer;--> statement-breakpoint
ALTER TABLE `racks` ADD `price_cents` integer;