-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - MIGRATION 007 (PHASE 03)
-- Core Stock Opname Operational Schema, Multi-Area & Team Assignment,
-- Authoritative Inventory Balance Seeding & Pimpinan-Only Approval RBAC
-- =============================================================================

USE `acm_authentication`;

-- 1. Add pic_operator_id to stock_opname_sessions if not exists
-- (Handled idempotently in runMigrations.js)

-- 2. Multi-Area Coverage per Opname Session
CREATE TABLE IF NOT EXISTS `stock_opname_session_areas` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `warehouse_area_id` INT UNSIGNED NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_opname_session_area` (`session_id`, `warehouse_area_id`),
  KEY `idx_osa_area` (`warehouse_area_id`),
  CONSTRAINT `fk_osa_session` FOREIGN KEY (`session_id`) REFERENCES `stock_opname_sessions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_osa_area` FOREIGN KEY (`warehouse_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Team Member Assignments per Opname Session
CREATE TABLE IF NOT EXISTS `stock_opname_session_members` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `role_in_team` VARCHAR(50) NOT NULL DEFAULT 'member',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_opname_member` (`session_id`, `user_id`),
  KEY `idx_osm_user` (`user_id`),
  CONSTRAINT `fk_osm_session` FOREIGN KEY (`session_id`) REFERENCES `stock_opname_sessions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_osm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Initial Seed for inventory_balances from existing stock_opname_items & master items
INSERT IGNORE INTO `inventory_balances` (`item_id`, `warehouse_area_id`, `quantity`, `version`, `last_adjusted_at`)
SELECT DISTINCT oi.item_id, oi.warehouse_area_id, oi.system_qty, 1, NOW()
FROM `stock_opname_items` oi
WHERE oi.warehouse_area_id IS NOT NULL;

-- 5. Backfill default_warehouse_id & default_area_id on items based on inventory_balances
UPDATE `items` i
JOIN `inventory_balances` ib ON ib.item_id = i.id
JOIN `warehouse_areas` wa ON wa.id = ib.warehouse_area_id
SET i.default_warehouse_id = wa.warehouse_id,
    i.default_area_id = wa.id
WHERE i.default_warehouse_id IS NULL;

-- 6. Backfill session areas from stock_opname_items
INSERT IGNORE INTO `stock_opname_session_areas` (`session_id`, `warehouse_area_id`)
SELECT DISTINCT oi.session_id, oi.warehouse_area_id
FROM `stock_opname_items` oi
WHERE oi.warehouse_area_id IS NOT NULL;

-- 7. Backfill pic_operator_id on stock_opname_sessions
UPDATE `stock_opname_sessions` s
JOIN `users` u ON u.name = 'Rizki Pratama'
SET s.pic_operator_id = u.id
WHERE s.pic_operator_id IS NULL AND s.id = 1;

UPDATE `stock_opname_sessions` s
JOIN `users` u ON u.name = 'Siti Nuraeni'
SET s.pic_operator_id = u.id
WHERE s.pic_operator_id IS NULL AND s.id = 2;

UPDATE `stock_opname_sessions` s
JOIN `users` u ON u.name = 'Dewi Lestari'
SET s.pic_operator_id = u.id
WHERE s.pic_operator_id IS NULL AND s.id = 3;

UPDATE `stock_opname_sessions` s
JOIN `users` u ON u.name = 'Dika Saputra'
SET s.pic_operator_id = u.id
WHERE s.pic_operator_id IS NULL AND s.id = 4;

UPDATE `stock_opname_sessions` s
JOIN `users` u ON u.name = 'Andi Saputra'
SET s.pic_operator_id = u.id
WHERE s.pic_operator_id IS NULL AND s.id = 5;

-- Fallback for remaining sessions: assign to first active operator
UPDATE `stock_opname_sessions` s
CROSS JOIN (
  SELECT id FROM `users` WHERE role = 'operator' AND is_active = 1 ORDER BY id ASC LIMIT 1
) op
SET s.pic_operator_id = op.id
WHERE s.pic_operator_id IS NULL;

-- 8. Backfill PIC into stock_opname_session_members
INSERT IGNORE INTO `stock_opname_session_members` (`session_id`, `user_id`, `role_in_team`)
SELECT s.id, s.pic_operator_id, 'pic'
FROM `stock_opname_sessions` s
WHERE s.pic_operator_id IS NOT NULL;

-- 9. RBAC Alignment: opname.approve strictly restricted to Pimpinan
DELETE rp FROM `role_permissions` rp
JOIN `roles` r ON r.id = rp.role_id
JOIN `permissions` p ON p.id = rp.permission_id
WHERE r.code IN ('admin', 'operator') AND p.code = 'opname.approve';

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p ON p.code = 'opname.approve'
WHERE r.code = 'pimpinan';

-- Ensure operator has opname.manage & opname.view
INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p ON p.code IN ('opname.manage', 'opname.view')
WHERE r.code = 'operator';

-- Register migration record
INSERT IGNORE INTO `schema_migrations` (`migration_name`) VALUES ('007_phase03_core_stock_opname');
