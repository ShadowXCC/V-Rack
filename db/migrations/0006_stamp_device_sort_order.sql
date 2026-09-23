-- `devices.sort_order` has existed since the first migration and has been the
-- key `loadLab` orders by for just as long, but nothing in the application
-- ever wrote it. Every device in every existing lab therefore sits at 0, and
-- the order a location lists its contents in is whatever order SQLite happened
-- to scan them — stable in practice, but not anything the user chose or could
-- change.
--
-- Rearranging a surface makes that column mean something, so it has to start
-- out meaning what is already on screen. Each device is stamped with its
-- position among its own container's contents in `rowid` order, which is the
-- order an unqualified scan returns and therefore exactly the order everyone
-- is looking at today. Nothing visibly moves; the arrangement simply becomes
-- something the database states rather than something it happens to do.
--
-- A lab restored from an export is preserved too: its rows were inserted in
-- the file's array order, which was itself written out in `sort_order` order.
--
-- Note `IS` rather than `=`. A device with no rack is in the loose bucket and
-- a device with no parent is standing on its own, so both nulls are real
-- groups rather than missing data — and `=` against null is null, which would
-- match nothing and stamp every such device 0.
UPDATE `devices`
   SET `sort_order` = (
     SELECT COUNT(*)
       FROM `devices` AS `earlier`
      WHERE `earlier`.`rowid` < `devices`.`rowid`
        AND `earlier`.`rack_id`          IS `devices`.`rack_id`
        AND `earlier`.`parent_device_id` IS `devices`.`parent_device_id`
   );
