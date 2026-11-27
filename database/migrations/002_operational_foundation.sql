-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - MIGRATION 002
-- O-Stock Operational Foundation Schema
-- Tables: roles, permissions, role_permissions, warehouses, warehouse_areas,
--         categories, units, items, stock_opname_sessions, stock_opname_items,
--         schema_migrations + audit_logs entity columns
-- Safe & Idempotent Reference Script for MySQL 8.x (preserves existing data)
-- =============================================================================

USE `acm_authentication`;

-- 0. Migration Tracking Table
CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `migration_name` VARCHAR(150) NOT NULL,
  `applied_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`migration_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Roles & Permissions (Normalized RBAC Catalog alongside users.role)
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

-- 2. Warehouses & Warehouse Areas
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

-- 3. Categories & Units (supports integer & decimal material units)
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

-- 4. Master Items (supports DECIMAL(15,4) for fractional material quantities)
CREATE TABLE IF NOT EXISTS `items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `unit_id` INT UNSIGNED NOT NULL,
  `default_warehouse_id` INT UNSIGNED NULL,
  `default_area_id` INT UNSIGNED NULL,
  `system_stock` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
  `min_stock` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
  `description` TEXT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` INT UNSIGNED NULL,
  `updated_by` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_items_code` (`item_code`),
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
  CONSTRAINT `fk_items_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_items_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Stock Opname Sessions & Stock Opname Items
CREATE TABLE IF NOT EXISTS `stock_opname_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_code` VARCHAR(50) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `period_label` VARCHAR(100) NULL,
  `opname_date` DATE NOT NULL,
  `warehouse_id` INT UNSIGNED NOT NULL,
  `status` ENUM('draft', 'berjalan', 'selesai', 'dibatalkan') NOT NULL DEFAULT 'draft',
  `notes` TEXT NULL,
  `started_at` DATETIME NULL,
  `completed_at` DATETIME NULL,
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
  CONSTRAINT `fk_opname_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_opname_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `stock_opname_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `item_id` INT UNSIGNED NOT NULL,
  `warehouse_area_id` INT UNSIGNED NULL,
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
  KEY `idx_opname_items_session` (`session_id`),
  KEY `idx_opname_items_item` (`item_id`),
  KEY `idx_opname_items_area` (`warehouse_area_id`),
  KEY `idx_opname_items_status` (`status`),
  CONSTRAINT `fk_oi_session` FOREIGN KEY (`session_id`) REFERENCES `stock_opname_sessions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_area` FOREIGN KEY (`warehouse_area_id`) REFERENCES `warehouse_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_oi_checked_by` FOREIGN KEY (`checked_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Audit Logs Extension (Executed idempotently in runMigrations.js)
-- Columns added if missing:
--   entity_type VARCHAR(100) NULL AFTER action
--   entity_id   BIGINT UNSIGNED NULL AFTER entity_type
--   INDEX idx_audit_entity (entity_type, entity_id)

-- 7. Initial Reference Master Data (Idempotent INSERT IGNORE)
INSERT IGNORE INTO `roles` (`code`, `name`, `description`) VALUES
  ('admin', 'Admin', 'Administrator sistem penuh termasuk Manage User dan konfigurasi'),
  ('operator', 'Operator', 'Petugas gudang pelaksana input dan penghitungan stock opname'),
  ('pimpinan', 'Pimpinan', 'Manajemen pemantau hasil opname dan laporan'),
  ('user', 'User', 'Akun standar kompatibilitas legacy');

INSERT IGNORE INTO `permissions` (`code`, `name`, `module`) VALUES
  ('dashboard.view', 'Lihat Dashboard', 'dashboard'),
  ('opname.view', 'Lihat Stock Opname', 'opname'),
  ('opname.manage', 'Kelola Kegiatan & Input Stock Opname', 'opname'),
  ('items.view', 'Lihat Data Barang', 'items'),
  ('items.manage', 'Kelola Data Barang', 'items'),
  ('warehouses.view', 'Lihat Data Gudang', 'warehouses'),
  ('warehouses.manage', 'Kelola Data Gudang & Area', 'warehouses'),
  ('reports.view', 'Lihat & Ekspor Laporan', 'reports'),
  ('users.manage', 'Kelola Akun Pengguna', 'users'),
  ('audit.view', 'Lihat Audit Log', 'audit');

INSERT IGNORE INTO `warehouses` (`code`, `name`, `location`, `description`) VALUES
  ('GDG-UTM', 'Gudang Utama', 'Area Produksi Utama PT ACM', 'Penyimpanan barang jadi dan elektronik utama'),
  ('GDG-BB', 'Gudang Bahan Baku', 'Gedung Bahan Baku PT ACM', 'Penyimpanan bahan baku produksi'),
  ('GDG-SPR', 'Gudang Sparepart', 'Area Maintenance PT ACM', 'Penyimpanan suku cadang dan perlengkapan');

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

