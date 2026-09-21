ALTER TABLE `devices` ADD `mount_width` text DEFAULT 'any' NOT NULL;--> statement-breakpoint
-- Devices never carried a physical width, so one has to be inferred for
-- everything already documented. The rule matches `defaultMountWidth` in
-- lib/specs/mountWidth.ts, and the two must not drift.
--
-- Deliberately not grandfathered: a device is given the width it really is,
-- not the width of whatever rack it was put in. Gear already mounted somewhere
-- too narrow is then named by the editor instead of being quietly blessed,
-- which is the whole point of teaching the app about width.
--
--   not on rails       -> 'any', the column default. Nothing in a location,
--                         on a shelf or bolted to a board needs ears.
--   fraction-width     -> '10in'. Half of 19" is 225mm and a third is 150mm;
--                         both clear 10" rails and neither clears 5".
--   full-width on rails-> '19in'.
--
-- The earless types are listed literally because that is what the registry
-- held when this was written; a migration describes a moment, not the registry
-- as it stands later. `u_height` is no use here — 0002 set every device to at
-- least 1U, so the type is what is left to tell a Pi from a PowerEdge.
UPDATE `devices`
   SET `mount_width` = CASE WHEN `width_fraction` = 'full' THEN '19in' ELSE '10in' END
 WHERE `mount_style` = 'rackmount'
   AND `type_slug` NOT IN (
     'tower-server', 'tower-pc', 'mini-pc', 'sbc', 'carrier-board',
     'compute-module', 'expansion-board', 'nas', 'access-point',
     'monitor', 'cloud-service'
   );
