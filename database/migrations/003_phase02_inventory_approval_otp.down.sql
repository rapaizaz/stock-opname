-- =============================================================================
-- PT ADITYA CREATIVES MANUFACTURING - ROLLBACK MIGRATION 003
-- Safely reverts Phase 02 additive schema objects if rollback is explicitly required.
-- WARNING: Dropping inventory_balances/movements/otps removes Phase 02 operational
--          balances and history. Only execute during controlled recovery.
-- =============================================================================

USE `acm_authentication`;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `password_reset_rate_limits`;
DROP TABLE IF EXISTS `password_reset_otps`;
DROP TABLE IF EXISTS `stock_opname_approvals`;
DROP TABLE IF EXISTS `inventory_movements`;
DROP TABLE IF EXISTS `inventory_balances`;

SET FOREIGN_KEY_CHECKS = 1;

DELETE FROM `role_permissions`
WHERE `permission_id` IN (SELECT `id` FROM `permissions` WHERE `code` = 'opname.approve');

DELETE FROM `permissions` WHERE `code` = 'opname.approve';

DELETE FROM `schema_migrations` WHERE `migration_name` = '003_phase02_inventory_approval_otp';

