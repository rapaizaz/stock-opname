-- =============================================================================
-- O-STOCK ACM — MIGRATION 004: UNIQUE NON-NULL ITEM BARCODE
-- Enforces unique non-NULL string barcodes on `items` while preserving NULL
-- barcodes and all existing item records (including leading zeros).
-- =============================================================================

-- 1. Normalize whitespace-only barcodes to NULL without mutating real values
UPDATE `items`
SET `barcode` = NULL
WHERE `barcode` IS NOT NULL AND TRIM(`barcode`) = '';

-- 2. Replace non-unique index with UNIQUE index (nullable column: multiple NULLs allowed)
--    Applied idempotently via backend/scripts/runMigrations.js -> applyMigration004()
-- DROP INDEX `idx_items_barcode` ON `items`;
-- ALTER TABLE `items` ADD UNIQUE KEY `uq_items_barcode` (`barcode`);

INSERT IGNORE INTO `schema_migrations` (`migration_name`)
VALUES ('004_unique_item_barcode');

