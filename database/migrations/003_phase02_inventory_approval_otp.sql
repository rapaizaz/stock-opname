-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - MIGRATION 003
-- Phase 02: Multi-Area Inventory Balances, Movements, Opname Approval & OTP
-- Safe & Idempotent Reference Script for MySQL 8.x (preserves all existing data)
--
-- IMPORTANT NOTE ON items.system_stock LEGACY STRATEGY:
-- - `items.system_stock` from Migration 002 is NOT dropped to maintain backward
--   compatibility with existing schema expectations.
-- - `inventory_balances` (item_id + warehouse_area_id) is the SINGLE SOURCE OF TRUTH
--   for live stock quantities across warehouses and areas.
-- - Do NOT update `items.system_stock` independently or split unknown legacy balances
--   across areas without explicit operator/admin assignment.
-- - Audit at migration time confirmed 0 rows in `items` and 0 rows with system_stock <> 0.
-- =============================================================================

USE `acm_authentication`;

-- 1. Inventory Balances (Single Source of Truth per Item x Area/Rak)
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

-- 2. Inventory Movements (Immutable Before/After Stock Adjustment Audit Trail)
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

-- 3. Stock Opname Approval History (Admin Approval & Rejection Decisions)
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

-- 4. Password Reset OTPs (Hashed HMAC OTPs, 5-min expiry, attempt limits, single-use reset token)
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

-- 5. Anti-Enumeration Rate-Limit Tracker for Password Reset Requests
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

-- 6. Column & Constraint Extensions Executed Idempotently in runMigrations.js:
-- - items: barcode VARCHAR(100) NULL (non-unique), archived_at DATETIME NULL,
--          archived_by INT UNSIGNED NULL, restored_at DATETIME NULL, restored_by INT UNSIGNED NULL
-- - stock_opname_sessions: expanded status ENUM + submitted_by, submitted_at,
--          approved_by, approved_at, rejected_by, rejected_at, rejection_reason, version
-- - stock_opname_items: balance_version_snapshot INT UNSIGNED NULL +
--          UNIQUE KEY uq_opname_session_item_area (session_id, item_id, warehouse_area_id)
-- - permissions: opname.approve permission assigned to admin role

INSERT IGNORE INTO `permissions` (`code`, `name`, `module`) VALUES
  ('opname.approve', 'Setujui / Tolak Penyesuaian Stock Opname', 'opname');

INSERT IGNORE INTO `role_permissions` (`role_id`, `permission_id`)
SELECT r.id, p.id FROM `roles` r JOIN `permissions` p ON p.code = 'opname.approve'
WHERE r.code = 'admin';

