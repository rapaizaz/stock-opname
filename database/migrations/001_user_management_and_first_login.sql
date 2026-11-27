-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - MIGRATION 001
-- User Management, Role Expansion (Admin, Operator, Pimpinan), First-Login Password
-- Change, and Audit Logs
-- Safe & Idempotent Reference Script for MySQL 8.x
-- =============================================================================

USE `acm_authentication`;

-- 1. Expand role ENUM to support Admin, Operator, Pimpinan (while preserving legacy 'user')
ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('admin', 'operator', 'pimpinan', 'user') NOT NULL DEFAULT 'operator';

-- 2. Add First-Login Temporary Password & Audit Columns if not present
-- Note: Executed safely via backend/scripts/runMigrations.js which verifies INFORMATION_SCHEMA
-- Columns added:
--   must_change_password TINYINT(1) NOT NULL DEFAULT 0
--   password_changed_at  DATETIME NULL
--   area_gudang          VARCHAR(100) NULL
--   created_by           INT UNSIGNED NULL
--   updated_by           INT UNSIGNED NULL

-- 3. Audit Logs Table for Account Management & Security Tracking
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `actor_id` INT UNSIGNED NULL,
  `target_user_id` INT UNSIGNED NULL,
  `action` VARCHAR(100) NOT NULL,
  `details` TEXT NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_audit_actor` (`actor_id`),
  INDEX `idx_audit_target` (`target_user_id`),
  INDEX `idx_audit_action` (`action`),
  INDEX `idx_audit_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

