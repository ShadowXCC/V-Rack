-- Mount styles used to answer two questions at once: how a device is fixed,
-- and where it lives. The "where" half is a container's job, so the values
-- that were really places become locations, and `mount_style` is left with
-- the three ways a device is actually attached plus `none` for anything in a
-- location, which is not attached to anything at all.
--
--   ontop       -> a "rack-top" location sitting on the rack it was in
--   floor       -> a Freestanding location, or no container
--   wall        -> a Wall location
--   freestanding-> a Freestanding location
--   cloud       -> a Cloud location
--
-- Only `ontop` can be migrated automatically: a device on top of a rack names
-- the rack it was on, so the location it belongs in can be created here. The
-- other four were never tied to a container, so they simply become `none` in
-- whatever container the device is already in, and the user moves them.

-- One "Top of <rack>" per rack that has anything standing on it. Every racks
-- column not listed is nullable or has a default.
INSERT INTO `racks` (`id`, `name`, `form_factor`, `sits_on_rack_id`, `u_height`, `sort_order`, `is_public`)
SELECT lower(hex(randomblob(8))), 'Top of ' || r.`name`, 'rack-top', r.`id`, 0, r.`sort_order`, r.`is_public`
  FROM `racks` r
 WHERE EXISTS (SELECT 1 FROM `devices` d WHERE d.`rack_id` = r.`id` AND d.`mount_style` = 'ontop');
--> statement-breakpoint
UPDATE `devices`
   SET `rack_id` = (SELECT t.`id` FROM `racks` t
                     WHERE t.`sits_on_rack_id` = `devices`.`rack_id`
                       AND t.`form_factor` = 'rack-top')
 WHERE `mount_style` = 'ontop'
   AND `rack_id` IS NOT NULL;
--> statement-breakpoint

-- Then the invariant the three placement columns have to satisfy. Order
-- matters: each statement assumes the ones above it have run.
UPDATE `devices` SET `mount_style` = 'shelf', `u_start` = NULL WHERE `parent_device_id` IS NOT NULL;
--> statement-breakpoint
-- Being carried by a board is not the same as standing on a shelf, and the
-- difference is load-bearing: a HAT can never have a power cable of its own,
-- so the power report stops asking for one only when it reads 'attached'.
-- The host types are listed literally because that is what they were when
-- this migration was written; a migration describes a moment, not the
-- registry as it stands later.
UPDATE `devices` SET `mount_style` = 'attached'
 WHERE `parent_device_id` IN (
   SELECT `id` FROM `devices` WHERE `type_slug` IN ('sbc', 'carrier-board', 'expansion-board')
 );
--> statement-breakpoint
UPDATE `devices` SET `mount_style` = 'rackmount' WHERE `parent_device_id` IS NULL AND `u_start` IS NOT NULL;
--> statement-breakpoint
-- No host and no unit is the unplaced state, which the rack editor lists so
-- the device stays reachable instead of disappearing.
UPDATE `devices` SET `mount_style` = 'rackmount' WHERE `parent_device_id` IS NULL AND `u_start` IS NULL;
--> statement-breakpoint

-- A location has no rails, so nothing in one is mounted. Matched on the
-- location slugs rather than "not a rack slug" so an unknown form factor
-- keeps the same fallback the app gives it, which is a rack.
UPDATE `devices` SET `mount_style` = 'none', `u_start` = NULL
 WHERE `rack_id` IS NULL
    OR `rack_id` IN (SELECT `id` FROM `racks`
                      WHERE `form_factor` IN ('table','freestanding','cloud','wall','desk','cabinet','rack-top'));
--> statement-breakpoint

-- A device of no height reserves nothing and can be mounted straight through.
-- Deliberately a flat 1 rather than each type's real default: switching on
-- derived shelf spans makes loaded shelves claim units that may already hold
-- something, and one unit caps how far that can reach. The inspector is where
-- a taller clearance gets set.
UPDATE `devices` SET `u_height` = 1 WHERE `u_height` < 1;
