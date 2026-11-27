-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - PHASE 04 MIGRATION (NON-DESTRUCTIVE)
-- 1. Persistent Notifications Table (notifications)
-- 2. Optimistic Concurrency Version on stock_opname_items (version)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `recipient_user_id` INT UNSIGNED NOT NULL,
  `type` VARCHAR(80) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `message` TEXT NOT NULL,
  `related_entity_type` VARCHAR(60) NULL,
  `related_entity_id` BIGINT UNSIGNED NULL,
  `dedup_key` VARCHAR(120) NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `read_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notif_recipient_dedup` (`recipient_user_id`, `dedup_key`),
  KEY `idx_notif_recipient_unread` (`recipient_user_id`, `is_read`, `created_at`),
  CONSTRAINT `fk_notif_recipient_user`
    FOREIGN KEY (`recipient_user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
