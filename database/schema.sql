-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - CONSOLIDATED DATABASE SCHEMA
-- Database: acm_authentication (MySQL 8.x)
-- Consolidated reference schema matching Migrations 001 & 002 (14 tables).
-- Note: For existing databases, run `npm run migrate` (backend/scripts/runMigrations.js)
-- for non-destructive, idempotent upgrades preserving all existing rows.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `acm_authentication`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `acm_authentication`;

-- 1. Schema Migration Tracking
CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `migration_name` VARCHAR(150) NOT NULL,
  `applied_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`migration_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Users Table (Migration 001)
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `username` VARCHAR(50) NOT NULL,
  `email` VARCHAR(100) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'operator', 'pimpinan', 'user') NOT NULL DEFAULT 'operator',
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 0,
  `password_changed_at` DATETIME DEFAULT NULL,
  `area_gudang` VARCHAR(100) DEFAULT NULL,
  `created_by` INT UNSIGNED DEFAULT NULL,
  `updated_by` INT UNSIGNED DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_login` (`username`, `email`),
  KEY `idx_users_role_status` (`role`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Express MySQL Sessions Table
CREATE TABLE IF NOT EXISTS `sessions` (
  `session_id` VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `expires` INT UNSIGNED NOT NULL,
  `data` MEDIUMTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
  PRIMARY KEY (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Audit Logs Table (Extended in Migration 002 for operational entities)
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_id` INT UNSIGNED DEFAULT NULL,
  `target_user_id` INT UNSIGNED DEFAULT NULL,
  `action` VARCHAR(100) NOT NULL,
  `entity_type` VARCHAR(100) DEFAULT NULL,
  `entity_id` BIGINT UNSIGNED DEFAULT NULL,
  `details` TEXT DEFAULT NULL,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_actor` (`actor_id`),
  KEY `idx_audit_target` (`target_user_id`),
  KEY `idx_audit_action` (`action`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`),
  KEY `idx_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Normalized RBAC Tables (Migration 002)
CREATE TABLE IF NOT EXISTS `roles` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `permissions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(100) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `module` VARCHAR(60) NOT NULL,
  `description` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_permissions_code` (`code`),
  KEY `idx_permissions_module` (`module`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `role_permissions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `role_id` INT UNSIGNED NOT NULL,
  `permission_id` INT UNSIGNED NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_role_permission` (`role_id`, `permission_id`),
  KEY `idx_rp_permission` (`permission_id`),
  CONSTRAINT `fk_rp_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_rp_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Warehouses & Warehouse Areas (Migration 002)
CREATE TABLE IF NOT EXISTS `warehouses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `location` VARCHAR(180) NULL,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` INT UNSIGNED NULL,
  `updated_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_warehouses_code` (`code`),
  UNIQUE KEY `uq_warehouses_name` (`name`),
  KEY `idx_warehouses_active` (`is_active`),
  CONSTRAINT `fk_warehouses_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_warehouses_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `warehouse_areas` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `warehouse_id` INT UNSIGNED NOT NULL,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_warehouse_area_code` (`warehouse_id`, `code`),
  KEY `idx_wa_warehouse_active` (`warehouse_id`, `is_active`),
  CONSTRAINT `fk_wa_warehouse` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Categories & Units (supporting integer & decimal material units)
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_code` (`code`),
  UNIQUE KEY `uq_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `units` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `allow_decimal` TINYINT(1) NOT NULL DEFAULT 0,
  `decimal_precision` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_units_code` (`code`),
  UNIQUE KEY `uq_units_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Master Items (DECIMAL(15,4) supports fractional material stock)
CREATE TABLE IF NOT EXISTS `items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_code` VARCHAR(50) NOT NULL,
  `barcode` VARCHAR(100) NULL,
  `name` VARCHAR(150) NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `unit_id` INT UNSIGNED NOT NULL,
  `default_warehouse_id` INT UNSIGNED NULL,
  `default_area_id` INT UNSIGNED NULL,
  `system_stock` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
  `min_stock` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
  `description` TEXT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `archived_at` DATETIME NULL,
  `archived_by` INT UNSIGNED NULL,
  `restored_at` DATETIME NULL,
  `restored_by` INT UNSIGNED NULL,
  `created_by` INT UNSIGNED NULL,
  `updated_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_items_code` (`item_code`),
  UNIQUE KEY `uq_items_barcode` (`barcode`),
  KEY `idx_items_name` (`name`),
  KEY `idx_items_category` (`category_id`),
  KEY `idx_items_unit` (`unit_id`),
  KEY `idx_items_warehouse` (`default_warehouse_id`),
  KEY `idx_items_area` (`default_area_id`),
  KEY `idx_items_active` (`is_active`),
  CONSTRAINT `fk_items_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_items_unit` FOREIGN KEY (`unit_id`) REFERENCES `units` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_items_warehouse` FOREIGN KEY (`default_warehouse_id`) REFERENCES `warehouses` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_area` FOREIGN KEY (`default_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_archived_by` FOREIGN KEY (`archived_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_restored_by` FOREIGN KEY (`restored_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Multi-Area Inventory Balances & Movement Audit Trail (Migration 003)
CREATE TABLE IF NOT EXISTS `inventory_balances` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_id` INT UNSIGNED NOT NULL,
  `warehouse_area_id` INT UNSIGNED NOT NULL,
  `quantity` DECIMAL(18,3) NOT NULL DEFAULT 0.000,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  `last_adjusted_by` INT UNSIGNED NULL,
  `last_adjusted_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_inv_balance_item_area` (`item_id`, `warehouse_area_id`),
  KEY `idx_inv_balance_item` (`item_id`),
  KEY `idx_inv_balance_area` (`warehouse_area_id`),
  KEY `idx_inv_balance_area_item` (`warehouse_area_id`, `item_id`),
  CONSTRAINT `chk_inv_balance_nonnegative` CHECK (`quantity` >= 0),
  CONSTRAINT `fk_ib_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_ib_area` FOREIGN KEY (`warehouse_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_ib_adjusted_by` FOREIGN KEY (`last_adjusted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `inventory_movements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_id` INT UNSIGNED NOT NULL,
  `warehouse_area_id` INT UNSIGNED NOT NULL,
  `movement_type` ENUM(
    'opening_balance',
    'opname_adjustment',
    'manual_adjustment',
    'import_balance',
    'transfer_in',
    'transfer_out'
  ) NOT NULL,
  `reference_type` VARCHAR(60) NULL,
  `reference_id` BIGINT UNSIGNED NULL,
  `qty_before` DECIMAL(18,3) NOT NULL,
  `qty_change` DECIMAL(18,3) NOT NULL,
  `qty_after` DECIMAL(18,3) NOT NULL,
  `balance_version_before` INT UNSIGNED NULL,
  `balance_version_after` INT UNSIGNED NULL,
  `notes` VARCHAR(255) NULL,
  `actor_id` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_im_item_created` (`item_id`, `created_at`),
  KEY `idx_im_area_created` (`warehouse_area_id`, `created_at`),
  KEY `idx_im_ref` (`reference_type`, `reference_id`),
  CONSTRAINT `fk_im_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_im_area` FOREIGN KEY (`warehouse_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_im_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Stock Opname Sessions, Items & Approval History
CREATE TABLE IF NOT EXISTS `stock_opname_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_code` VARCHAR(50) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `period_label` VARCHAR(100) NULL,
  `opname_date` DATE NOT NULL,
  `warehouse_id` INT UNSIGNED NOT NULL,
  `status` ENUM('draft', 'in_progress', 'submitted', 'pending_approval', 'approved', 'rejected', 'berjalan', 'selesai', 'dibatalkan') NOT NULL DEFAULT 'draft',
  `notes` TEXT NULL,
  `started_at` DATETIME NULL,
  `completed_at` DATETIME NULL,
  `submitted_by` INT UNSIGNED NULL,
  `submitted_at` DATETIME NULL,
  `approved_by` INT UNSIGNED NULL,
  `approved_at` DATETIME NULL,
  `rejected_by` INT UNSIGNED NULL,
  `rejected_at` DATETIME NULL,
  `rejection_reason` TEXT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_by` INT UNSIGNED NULL,
  `updated_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_opname_session_code` (`session_code`),
  KEY `idx_opname_date` (`opname_date`),
  KEY `idx_opname_warehouse` (`warehouse_id`),
  KEY `idx_opname_status` (`status`),
  CONSTRAINT `fk_opname_warehouse` FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_rejected_by` FOREIGN KEY (`rejected_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_opname_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `item_id` INT UNSIGNED NOT NULL,
  `warehouse_area_id` INT UNSIGNED NULL,
  `balance_version_snapshot` INT UNSIGNED NULL,
  `system_qty` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
  `physical_qty` DECIMAL(15,4) NULL,
  `discrepancy_qty` DECIMAL(15,4) GENERATED ALWAYS AS (
    CASE WHEN `physical_qty` IS NULL THEN NULL ELSE `physical_qty` - `system_qty` END
  ) STORED,
  `status` ENUM('tidak_diperiksa', 'sesuai', 'kurang', 'lebih', 'selesai') NOT NULL DEFAULT 'tidak_diperiksa',
  `notes` VARCHAR(255) NULL,
  `checked_by` INT UNSIGNED NULL,
  `checked_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_opname_session_item_area` (`session_id`, `item_id`, `warehouse_area_id`),
  KEY `idx_opname_items_session` (`session_id`),
  KEY `idx_opname_items_item` (`item_id`),
  KEY `idx_opname_items_area` (`warehouse_area_id`),
  KEY `idx_opname_items_status` (`status`),
  CONSTRAINT `fk_oi_session` FOREIGN KEY (`session_id`) REFERENCES `stock_opname_sessions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_area` FOREIGN KEY (`warehouse_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_checked_by` FOREIGN KEY (`checked_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_opname_approvals` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `decision` ENUM('approved', 'rejected') NOT NULL,
  `decided_by` INT UNSIGNED NOT NULL,
  `reason` TEXT NULL,
  `adjusted_items_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `conflict_details` TEXT NULL,
  `decided_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_soa_session` (`session_id`, `decided_at`),
  KEY `idx_soa_decided_by` (`decided_by`),
  CONSTRAINT `fk_soa_session` FOREIGN KEY (`session_id`) REFERENCES `stock_opname_sessions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_soa_decided_by` FOREIGN KEY (`decided_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Password Reset OTPs & Rate Limits (Migration 003)
CREATE TABLE IF NOT EXISTS `password_reset_otps` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `email` VARCHAR(100) NOT NULL,
  `otp_hash` VARCHAR(128) NOT NULL,
  `otp_salt` VARCHAR(64) NOT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `max_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `expires_at` DATETIME NOT NULL,
  `last_sent_at` DATETIME NOT NULL,
  `resend_available_at` DATETIME NOT NULL,
  `verified_at` DATETIME NULL,
  `reset_token_hash` VARCHAR(128) NULL,
  `reset_token_expires_at` DATETIME NULL,
  `used_at` DATETIME NULL,
  `invalidated_at` DATETIME NULL,
  `request_ip` VARCHAR(45) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pro_user_active` (`user_id`, `used_at`, `invalidated_at`),
  KEY `idx_pro_email_sent` (`email`, `last_sent_at`),
  KEY `idx_pro_expires` (`expires_at`),
  CONSTRAINT `fk_pro_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_reset_rate_limits` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email_hash` VARCHAR(128) NOT NULL,
  `request_ip` VARCHAR(45) NOT NULL,
  `action` ENUM('forgot', 'resend', 'verify') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_prrl_email_time` (`email_hash`, `action`, `created_at`),
  KEY `idx_prrl_ip_time` (`request_ip`, `action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Idempotent Initial Reference Master Data
INSERT IGNORE INTO `roles` (`code`, `name`, `description`) VALUES
  ('admin', 'Admin', 'Administrator sistem penuh termasuk Manage User dan konfigurasi'),
  ('operator', 'Operator', 'Petugas gudang pelaksana input dan penghitungan stock opname'),
  ('pimpinan', 'Pimpinan', 'Manajemen pemantau hasil opname dan laporan'),
  ('user', 'User', 'Akun standar kompatibilitas legacy');

INSERT IGNORE INTO `permissions` (`code`, `name`, `module`) VALUES
  ('dashboard.view', 'Lihat Dashboard', 'dashboard'),
  ('opname.view', 'Lihat Stock Opname', 'opname'),
  ('opname.manage', 'Kelola Kegiatan & Input Stock Opname', 'opname'),
  ('opname.approve', 'Setujui / Tolak Penyesuaian Stock Opname', 'opname'),
  ('items.view', 'Lihat Data Barang', 'items'),
  ('items.manage', 'Kelola Data Barang', 'items'),
  ('warehouses.view', 'Lihat Data Gudang', 'warehouses'),
  ('warehouses.manage', 'Kelola Data Gudang & Area', 'warehouses'),
  ('reports.view', 'Lihat & Ekspor Laporan', 'reports'),
  ('users.manage', 'Kelola Akun Pengguna', 'users'),
  ('audit.view', 'Lihat Audit Log', 'audit');

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r CROSS JOIN `permissions` p
WHERE r.code = 'admin';

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p
  ON p.code IN ('dashboard.view', 'opname.view', 'opname.manage', 'items.view', 'items.manage', 'warehouses.view', 'reports.view')
WHERE r.code = 'operator';

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p
  ON p.code IN ('dashboard.view', 'opname.view', 'items.view', 'warehouses.view', 'reports.view', 'audit.view')
WHERE r.code IN ('pimpinan', 'user');

INSERT IGNORE INTO `warehouses` (`code`, `name`, `location`, `description`) VALUES
  ('GDG-UTM', 'Gudang Utama', 'Area Produksi Utama PT ACM', 'Penyimpanan barang jadi dan elektronik utama'),
  ('GDG-BB', 'Gudang Bahan Baku', 'Gedung Bahan Baku PT ACM', 'Penyimpanan bahan baku produksi'),
  ('GDG-SPR', 'Gudang Sparepart', 'Area Maintenance PT ACM', 'Penyimpanan suku cadang dan perlengkapan');

INSERT IGNORE INTO `warehouse_areas` (`warehouse_id`, `code`, `name`, `description`)
SELECT id, CONCAT(code, '-A1'), CONCAT('Area Umum ', name), CONCAT('Zona penyimpanan utama pada ', name)
FROM `warehouses`;

INSERT IGNORE INTO `categories` (`code`, `name`, `description`) VALUES
  ('CAT-ELK', 'Elektronik', 'Perangkat elektronik kantor dan operasional'),
  ('CAT-SPR', 'Sparepart', 'Suku cadang mesin dan perangkat keras'),
  ('CAT-BB', 'Bahan Baku', 'Material dan bahan baku produksi'),
  ('CAT-ATK', 'ATK', 'Alat tulis kantor dan perlengkapan administrasi');

INSERT IGNORE INTO `units` (`code`, `name`, `allow_decimal`, `decimal_precision`, `description`) VALUES
  ('UNIT', 'Unit', 0, 0, 'Satuan unit diskrit'),
  ('PCS', 'Pcs', 0, 0, 'Satuan buah/pieces'),
  ('BOX', 'Box', 0, 0, 'Satuan kemasan box'),
  ('KG', 'Kilogram', 1, 3, 'Satuan berat material (mendukung desimal hingga 3 angka)'),
  ('M', 'Meter', 1, 2, 'Satuan panjang material (mendukung desimal hingga 2 angka)'),
  ('L', 'Liter', 1, 3, 'Satuan volume cairan material (mendukung desimal)');

INSERT IGNORE INTO `schema_migrations` (`migration_name`) VALUES
  ('001_user_management_and_first_login'),
  ('002_operational_foundation'),
  ('003_phase02_inventory_approval_otp'),
  ('004_unique_item_barcode'),
  ('005_account_profile_preferences');

-- 13. Account Profile Preferences & Email Change Verification (Migration 005)
CREATE TABLE IF NOT EXISTS `user_preferences` (
  `user_id` INT UNSIGNED NOT NULL,
  `date_format` ENUM('DD_MMM_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD') NOT NULL DEFAULT 'DD_MMM_YYYY',
  `rows_per_page` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  `in_app_notifications` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_user_preferences_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_change_requests` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `new_email` VARCHAR(100) NOT NULL,
  `otp_hash` VARCHAR(128) NOT NULL,
  `otp_salt` VARCHAR(64) NOT NULL,
  `attempt_count` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `max_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `expires_at` DATETIME NOT NULL,
  `verified_at` DATETIME NULL,
  `invalidated_at` DATETIME NULL,
  `request_ip` VARCHAR(45) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ecr_user_active` (`user_id`, `verified_at`, `invalidated_at`),
  KEY `idx_ecr_expires` (`expires_at`),
  CONSTRAINT `fk_ecr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
