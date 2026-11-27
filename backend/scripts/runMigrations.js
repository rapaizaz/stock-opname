/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - SAFE IDEMPOTENT MIGRATION RUNNER
 * Inspects INFORMATION_SCHEMA before altering tables; preserves all existing data.
 * Applies Migration 001 (User Management) and Migration 002 (O-Stock Foundation).
 * =============================================================================
 */

const { pool } = require('../config/database');

async function columnExists(tableName, columnName) {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [tableName, columnName]
  );
  return rows.length > 0;
}

async function indexExists(tableName, indexName) {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [tableName, indexName]
  );
  return rows.length > 0;
}

async function constraintExists(tableName, constraintName) {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? LIMIT 1`,
    [tableName, constraintName]
  );
  return rows.length > 0;
}

async function applyMigration001() {
  // 1. Ensure role ENUM includes admin, operator, pimpinan, user
  const [roleCol] = await pool.query(
    `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role' LIMIT 1`
  );
  if (roleCol.length > 0) {
    const colType = roleCol[0].COLUMN_TYPE || '';
    if (!colType.includes('operator') || !colType.includes('pimpinan')) {
      await pool.query(
        `ALTER TABLE users MODIFY COLUMN role ENUM('admin','operator','pimpinan','user') NOT NULL DEFAULT 'operator'`
      );
      console.log('[Migration 001] Updated users.role ENUM to include operator & pimpinan.');
    }
  }

  // 2. Safely add missing columns on users table
  const userColumns = [
    { name: 'must_change_password', def: 'TINYINT(1) NOT NULL DEFAULT 0 AFTER `role`' },
    { name: 'password_changed_at', def: 'DATETIME NULL AFTER `must_change_password`' },
    { name: 'area_gudang', def: 'VARCHAR(100) NULL AFTER `password_changed_at`' },
    { name: 'created_by', def: 'INT UNSIGNED NULL AFTER `area_gudang`' },
    { name: 'updated_by', def: 'INT UNSIGNED NULL AFTER `created_by`' }
  ];

  for (const col of userColumns) {
    if (!(await columnExists('users', col.name))) {
      await pool.query(`ALTER TABLE users ADD COLUMN \`${col.name}\` ${col.def}`);
      console.log(`[Migration 001] Added column users.${col.name}.`);
    }
  }

  if (!(await indexExists('users', 'idx_users_role_status'))) {
    await pool.query('CREATE INDEX `idx_users_role_status` ON `users` (`role`, `is_active`)');
    console.log('[Migration 001] Created index idx_users_role_status.');
  }

  // 3. Create audit_logs base table if not exists
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`audit_logs\` (
      \`id\` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      \`actor_id\` INT UNSIGNED NULL,
      \`target_user_id\` INT UNSIGNED NULL,
      \`action\` VARCHAR(100) NOT NULL,
      \`details\` TEXT NULL,
      \`ip_address\` VARCHAR(45) NULL,
      \`user_agent\` VARCHAR(255) NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX \`idx_audit_actor\` (\`actor_id\`),
      INDEX \`idx_audit_target\` (\`target_user_id\`),
      INDEX \`idx_audit_action\` (\`action\`),
      INDEX \`idx_audit_created\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function applyMigration002() {
  // 0. Migration tracking table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
      \`migration_name\` VARCHAR(150) NOT NULL,
      \`applied_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`migration_name\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 1. Normalized RBAC tables
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`roles\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`description\` VARCHAR(255) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_roles_code\` (\`code\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`permissions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(100) NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`module\` VARCHAR(60) NOT NULL,
      \`description\` VARCHAR(255) NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_permissions_code\` (\`code\`),
      KEY \`idx_permissions_module\` (\`module\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`role_permissions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`role_id\` INT UNSIGNED NOT NULL,
      \`permission_id\` INT UNSIGNED NOT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_role_permission\` (\`role_id\`, \`permission_id\`),
      KEY \`idx_rp_permission\` (\`permission_id\`),
      CONSTRAINT \`fk_rp_role\` FOREIGN KEY (\`role_id\`) REFERENCES \`roles\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_rp_permission\` FOREIGN KEY (\`permission_id\`) REFERENCES \`permissions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 2. Warehouses & Warehouse Areas
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`warehouses\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`location\` VARCHAR(180) NULL,
      \`description\` VARCHAR(255) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_by\` INT UNSIGNED NULL,
      \`updated_by\` INT UNSIGNED NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_warehouses_code\` (\`code\`),
      UNIQUE KEY \`uq_warehouses_name\` (\`name\`),
      KEY \`idx_warehouses_active\` (\`is_active\`),
      CONSTRAINT \`fk_warehouses_created_by\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_warehouses_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`warehouse_areas\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`warehouse_id\` INT UNSIGNED NOT NULL,
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`description\` VARCHAR(255) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_warehouse_area_code\` (\`warehouse_id\`, \`code\`),
      KEY \`idx_wa_warehouse_active\` (\`warehouse_id\`, \`is_active\`),
      CONSTRAINT \`fk_wa_warehouse\` FOREIGN KEY (\`warehouse_id\`) REFERENCES \`warehouses\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Categories & Units (supporting decimal material quantities)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`categories\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(100) NOT NULL,
      \`description\` VARCHAR(255) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_categories_code\` (\`code\`),
      UNIQUE KEY \`uq_categories_name\` (\`name\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`units\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(30) NOT NULL,
      \`name\` VARCHAR(80) NOT NULL,
      \`allow_decimal\` TINYINT(1) NOT NULL DEFAULT 0,
      \`decimal_precision\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`description\` VARCHAR(255) NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_units_code\` (\`code\`),
      UNIQUE KEY \`uq_units_name\` (\`name\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 4. Master Items
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`items\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`item_code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(150) NOT NULL,
      \`category_id\` INT UNSIGNED NOT NULL,
      \`unit_id\` INT UNSIGNED NOT NULL,
      \`default_warehouse_id\` INT UNSIGNED NULL,
      \`default_area_id\` INT UNSIGNED NULL,
      \`system_stock\` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
      \`min_stock\` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
      \`description\` TEXT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_by\` INT UNSIGNED NULL,
      \`updated_by\` INT UNSIGNED NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_items_code\` (\`item_code\`),
      KEY \`idx_items_name\` (\`name\`),
      KEY \`idx_items_category\` (\`category_id\`),
      KEY \`idx_items_unit\` (\`unit_id\`),
      KEY \`idx_items_warehouse\` (\`default_warehouse_id\`),
      KEY \`idx_items_area\` (\`default_area_id\`),
      KEY \`idx_items_active\` (\`is_active\`),
      CONSTRAINT \`fk_items_category\` FOREIGN KEY (\`category_id\`) REFERENCES \`categories\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_items_unit\` FOREIGN KEY (\`unit_id\`) REFERENCES \`units\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_items_warehouse\` FOREIGN KEY (\`default_warehouse_id\`) REFERENCES \`warehouses\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_items_area\` FOREIGN KEY (\`default_area_id\`) REFERENCES \`warehouse_areas\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_items_created_by\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_items_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 5. Stock Opname Sessions & Items
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`stock_opname_sessions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`session_code\` VARCHAR(50) NOT NULL,
      \`title\` VARCHAR(150) NOT NULL,
      \`period_label\` VARCHAR(100) NULL,
      \`opname_date\` DATE NOT NULL,
      \`warehouse_id\` INT UNSIGNED NOT NULL,
      \`status\` ENUM('draft', 'berjalan', 'selesai', 'dibatalkan') NOT NULL DEFAULT 'draft',
      \`notes\` TEXT NULL,
      \`started_at\` DATETIME NULL,
      \`completed_at\` DATETIME NULL,
      \`created_by\` INT UNSIGNED NULL,
      \`updated_by\` INT UNSIGNED NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_opname_session_code\` (\`session_code\`),
      KEY \`idx_opname_date\` (\`opname_date\`),
      KEY \`idx_opname_warehouse\` (\`warehouse_id\`),
      KEY \`idx_opname_status\` (\`status\`),
      CONSTRAINT \`fk_opname_warehouse\` FOREIGN KEY (\`warehouse_id\`) REFERENCES \`warehouses\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_opname_created_by\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_opname_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`stock_opname_items\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`session_id\` INT UNSIGNED NOT NULL,
      \`item_id\` INT UNSIGNED NOT NULL,
      \`warehouse_area_id\` INT UNSIGNED NULL,
      \`system_qty\` DECIMAL(15,4) NOT NULL DEFAULT 0.0000,
      \`physical_qty\` DECIMAL(15,4) NULL,
      \`discrepancy_qty\` DECIMAL(15,4) GENERATED ALWAYS AS (
        CASE WHEN \`physical_qty\` IS NULL THEN NULL ELSE \`physical_qty\` - \`system_qty\` END
      ) STORED,
      \`status\` ENUM('tidak_diperiksa', 'sesuai', 'kurang', 'lebih', 'selesai') NOT NULL DEFAULT 'tidak_diperiksa',
      \`notes\` VARCHAR(255) NULL,
      \`checked_by\` INT UNSIGNED NULL,
      \`checked_at\` DATETIME NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_opname_items_session\` (\`session_id\`),
      KEY \`idx_opname_items_item\` (\`item_id\`),
      KEY \`idx_opname_items_area\` (\`warehouse_area_id\`),
      KEY \`idx_opname_items_status\` (\`status\`),
      CONSTRAINT \`fk_oi_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`stock_opname_sessions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_oi_item\` FOREIGN KEY (\`item_id\`) REFERENCES \`items\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_oi_area\` FOREIGN KEY (\`warehouse_area_id\`) REFERENCES \`warehouse_areas\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_oi_checked_by\` FOREIGN KEY (\`checked_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 6. Safely extend audit_logs for operational entities
  if (!(await columnExists('audit_logs', 'entity_type'))) {
    await pool.query('ALTER TABLE `audit_logs` ADD COLUMN `entity_type` VARCHAR(100) NULL AFTER `action`');
    console.log('[Migration 002] Added column audit_logs.entity_type.');
  }
  if (!(await columnExists('audit_logs', 'entity_id'))) {
    await pool.query('ALTER TABLE `audit_logs` ADD COLUMN `entity_id` BIGINT UNSIGNED NULL AFTER `entity_type`');
    console.log('[Migration 002] Added column audit_logs.entity_id.');
  }
  if (!(await indexExists('audit_logs', 'idx_audit_entity'))) {
    await pool.query('CREATE INDEX `idx_audit_entity` ON `audit_logs` (`entity_type`, `entity_id`)');
    console.log('[Migration 002] Created index idx_audit_entity.');
  }

  // 7. Seed master reference lookups idempotently (INSERT IGNORE preserves all existing data)
  await pool.query(`
    INSERT IGNORE INTO \`roles\` (\`code\`, \`name\`, \`description\`) VALUES
      ('admin', 'Admin', 'Administrator sistem penuh termasuk Manage User dan konfigurasi'),
      ('operator', 'Operator', 'Petugas gudang pelaksana input dan penghitungan stock opname'),
      ('pimpinan', 'Pimpinan', 'Manajemen pemantau hasil opname dan laporan'),
      ('user', 'User', 'Akun standar kompatibilitas legacy')
  `);

  await pool.query(`
    INSERT IGNORE INTO \`permissions\` (\`code\`, \`name\`, \`module\`) VALUES
      ('dashboard.view', 'Lihat Dashboard', 'dashboard'),
      ('opname.view', 'Lihat Stock Opname', 'opname'),
      ('opname.manage', 'Kelola Kegiatan & Input Stock Opname', 'opname'),
      ('items.view', 'Lihat Data Barang', 'items'),
      ('items.manage', 'Kelola Data Barang', 'items'),
      ('warehouses.view', 'Lihat Data Gudang', 'warehouses'),
      ('warehouses.manage', 'Kelola Data Gudang & Area', 'warehouses'),
      ('reports.view', 'Lihat & Ekspor Laporan', 'reports'),
      ('users.manage', 'Kelola Akun Pengguna', 'users'),
      ('audit.view', 'Lihat Audit Log', 'audit')
  `);

  // Admin gets all permissions; Operator gets operational view+manage; Pimpinan gets read/report visibility
  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r CROSS JOIN \`permissions\` p
    WHERE r.code = 'admin'
  `);
  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r JOIN \`permissions\` p
      ON p.code IN ('dashboard.view', 'opname.view', 'opname.manage', 'items.view', 'items.manage', 'warehouses.view', 'reports.view')
    WHERE r.code = 'operator'
  `);
  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r JOIN \`permissions\` p
      ON p.code IN ('dashboard.view', 'opname.view', 'items.view', 'warehouses.view', 'reports.view', 'audit.view')
    WHERE r.code IN ('pimpinan', 'user')
  `);

  await pool.query(`
    INSERT IGNORE INTO \`warehouses\` (\`code\`, \`name\`, \`location\`, \`description\`) VALUES
      ('GDG-UTM', 'Gudang Utama', 'Area Produksi Utama PT ACM', 'Penyimpanan barang jadi dan elektronik utama'),
      ('GDG-BB', 'Gudang Bahan Baku', 'Gedung Bahan Baku PT ACM', 'Penyimpanan bahan baku produksi'),
      ('GDG-SPR', 'Gudang Sparepart', 'Area Maintenance PT ACM', 'Penyimpanan suku cadang dan perlengkapan')
  `);

  await pool.query(`
    INSERT IGNORE INTO \`warehouse_areas\` (\`warehouse_id\`, \`code\`, \`name\`, \`description\`)
    SELECT id, CONCAT(code, '-A1'), CONCAT('Area Umum ', name), CONCAT('Zona penyimpanan utama pada ', name)
    FROM \`warehouses\`
  `);

  await pool.query(`
    INSERT IGNORE INTO \`categories\` (\`code\`, \`name\`, \`description\`) VALUES
      ('CAT-ELK', 'Elektronik', 'Perangkat elektronik kantor dan operasional'),
      ('CAT-SPR', 'Sparepart', 'Suku cadang mesin dan perangkat keras'),
      ('CAT-BB', 'Bahan Baku', 'Material dan bahan baku produksi'),
      ('CAT-ATK', 'ATK', 'Alat tulis kantor dan perlengkapan administrasi')
  `);

  await pool.query(`
    INSERT IGNORE INTO \`units\` (\`code\`, \`name\`, \`allow_decimal\`, \`decimal_precision\`, \`description\`) VALUES
      ('UNIT', 'Unit', 0, 0, 'Satuan unit diskrit'),
      ('PCS', 'Pcs', 0, 0, 'Satuan buah/pieces'),
      ('BOX', 'Box', 0, 0, 'Satuan kemasan box'),
      ('KG', 'Kilogram', 1, 3, 'Satuan berat material (mendukung desimal hingga 3 angka)'),
      ('M', 'Meter', 1, 2, 'Satuan panjang material (mendukung desimal hingga 2 angka)'),
      ('L', 'Liter', 1, 3, 'Satuan volume cairan material (mendukung desimal)')
  `);

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES
      ('001_user_management_and_first_login'),
      ('002_operational_foundation')`
  );
}

async function applyMigration003() {
  // 1. Safely extend `items` for non-unique barcode support & soft-delete/restore tracking
  const itemColumns = [
    { name: 'barcode', def: 'VARCHAR(100) NULL AFTER `item_code`' },
    { name: 'archived_at', def: 'DATETIME NULL AFTER `is_active`' },
    { name: 'archived_by', def: 'INT UNSIGNED NULL AFTER `archived_at`' },
    { name: 'restored_at', def: 'DATETIME NULL AFTER `archived_by`' },
    { name: 'restored_by', def: 'INT UNSIGNED NULL AFTER `restored_at`' }
  ];

  for (const col of itemColumns) {
    if (!(await columnExists('items', col.name))) {
      await pool.query(`ALTER TABLE \`items\` ADD COLUMN \`${col.name}\` ${col.def}`);
      console.log(`[Migration 003] Added column items.${col.name}.`);
    }
  }

  if (!(await indexExists('items', 'idx_items_barcode')) && !(await indexExists('items', 'uq_items_barcode'))) {
    await pool.query('CREATE INDEX `idx_items_barcode` ON `items` (`barcode`)');
    console.log('[Migration 003] Created non-unique index idx_items_barcode.');
  }

  if (!(await constraintExists('items', 'fk_items_archived_by'))) {
    await pool.query(
      'ALTER TABLE `items` ADD CONSTRAINT `fk_items_archived_by` FOREIGN KEY (`archived_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
  }
  if (!(await constraintExists('items', 'fk_items_restored_by'))) {
    await pool.query(
      'ALTER TABLE `items` ADD CONSTRAINT `fk_items_restored_by` FOREIGN KEY (`restored_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
  }

  // 2. Inventory Balances (Single Source of Truth per Item x Area/Rak)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`inventory_balances\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`item_id\` INT UNSIGNED NOT NULL,
      \`warehouse_area_id\` INT UNSIGNED NOT NULL,
      \`quantity\` DECIMAL(18,3) NOT NULL DEFAULT 0.000,
      \`version\` INT UNSIGNED NOT NULL DEFAULT 1,
      \`last_adjusted_by\` INT UNSIGNED NULL,
      \`last_adjusted_at\` DATETIME NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_inv_balance_item_area\` (\`item_id\`, \`warehouse_area_id\`),
      KEY \`idx_inv_balance_item\` (\`item_id\`),
      KEY \`idx_inv_balance_area\` (\`warehouse_area_id\`),
      KEY \`idx_inv_balance_area_item\` (\`warehouse_area_id\`, \`item_id\`),
      CONSTRAINT \`chk_inv_balance_nonnegative\` CHECK (\`quantity\` >= 0),
      CONSTRAINT \`fk_ib_item\` FOREIGN KEY (\`item_id\`) REFERENCES \`items\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_ib_area\` FOREIGN KEY (\`warehouse_area_id\`) REFERENCES \`warehouse_areas\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_ib_adjusted_by\` FOREIGN KEY (\`last_adjusted_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Legacy items.system_stock audit & non-destructive safe migration strategy
  const [[legacyRow]] = await pool.query(
    'SELECT COUNT(*) AS cnt FROM `items` WHERE `system_stock` <> 0'
  );
  if (legacyRow && Number(legacyRow.cnt) > 0) {
    // Only migrate rows whose default_area_id is explicitly known and not yet present in inventory_balances
    const [knownInserted] = await pool.query(`
      INSERT IGNORE INTO \`inventory_balances\` (\`item_id\`, \`warehouse_area_id\`, \`quantity\`, \`version\`)
      SELECT i.id, i.default_area_id, ROUND(i.system_stock, 3), 1
      FROM \`items\` i
      WHERE i.system_stock <> 0 AND i.default_area_id IS NOT NULL
    `);
    const [[unknownRows]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM `items` WHERE `system_stock` <> 0 AND `default_area_id` IS NULL'
    );
    console.log(
      `[Migration 003] Migrated ${knownInserted.affectedRows || 0} known-area item balances from items.system_stock.`
    );
    if (unknownRows && Number(unknownRows.cnt) > 0) {
      console.warn(
        `[Migration 003] WARNING: ${unknownRows.cnt} legacy items have non-zero system_stock without default_area_id. Decision required before assigning area balances.`
      );
    }
  }

  // 3. Inventory Movements (Immutable Before/After Stock Adjustment Audit Trail)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`inventory_movements\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`item_id\` INT UNSIGNED NOT NULL,
      \`warehouse_area_id\` INT UNSIGNED NOT NULL,
      \`movement_type\` ENUM('opening_balance', 'opname_adjustment', 'manual_adjustment', 'import_balance', 'transfer_in', 'transfer_out') NOT NULL,
      \`reference_type\` VARCHAR(60) NULL,
      \`reference_id\` BIGINT UNSIGNED NULL,
      \`qty_before\` DECIMAL(18,3) NOT NULL,
      \`qty_change\` DECIMAL(18,3) NOT NULL,
      \`qty_after\` DECIMAL(18,3) NOT NULL,
      \`balance_version_before\` INT UNSIGNED NULL,
      \`balance_version_after\` INT UNSIGNED NULL,
      \`notes\` VARCHAR(255) NULL,
      \`actor_id\` INT UNSIGNED NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_im_item_created\` (\`item_id\`, \`created_at\`),
      KEY \`idx_im_area_created\` (\`warehouse_area_id\`, \`created_at\`),
      KEY \`idx_im_ref\` (\`reference_type\`, \`reference_id\`),
      CONSTRAINT \`fk_im_item\` FOREIGN KEY (\`item_id\`) REFERENCES \`items\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_im_area\` FOREIGN KEY (\`warehouse_area_id\`) REFERENCES \`warehouse_areas\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_im_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 4. Extend stock_opname_sessions & stock_opname_items + stock_opname_approvals
  const [sessionStatusCol] = await pool.query(
    `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_opname_sessions' AND COLUMN_NAME = 'status' LIMIT 1`
  );
  if (sessionStatusCol.length > 0) {
    const colType = sessionStatusCol[0].COLUMN_TYPE || '';
    if (!colType.includes('pending_approval') || !colType.includes('approved') || !colType.includes('rejected')) {
      await pool.query(
        `ALTER TABLE \`stock_opname_sessions\`
         MODIFY COLUMN \`status\` ENUM('draft', 'in_progress', 'submitted', 'pending_approval', 'approved', 'rejected', 'berjalan', 'selesai', 'dibatalkan')
         NOT NULL DEFAULT 'draft'`
      );
      console.log('[Migration 003] Extended stock_opname_sessions.status workflow ENUM.');
    }
  }

  const sessionColumns = [
    { name: 'submitted_by', def: 'INT UNSIGNED NULL AFTER `completed_at`' },
    { name: 'submitted_at', def: 'DATETIME NULL AFTER `submitted_by`' },
    { name: 'approved_by', def: 'INT UNSIGNED NULL AFTER `submitted_at`' },
    { name: 'approved_at', def: 'DATETIME NULL AFTER `approved_by`' },
    { name: 'rejected_by', def: 'INT UNSIGNED NULL AFTER `approved_at`' },
    { name: 'rejected_at', def: 'DATETIME NULL AFTER `rejected_by`' },
    { name: 'rejection_reason', def: 'TEXT NULL AFTER `rejected_at`' },
    { name: 'version', def: 'INT UNSIGNED NOT NULL DEFAULT 1 AFTER `rejection_reason`' }
  ];

  for (const col of sessionColumns) {
    if (!(await columnExists('stock_opname_sessions', col.name))) {
      await pool.query(`ALTER TABLE \`stock_opname_sessions\` ADD COLUMN \`${col.name}\` ${col.def}`);
      console.log(`[Migration 003] Added column stock_opname_sessions.${col.name}.`);
    }
  }

  if (!(await constraintExists('stock_opname_sessions', 'fk_opname_submitted_by'))) {
    await pool.query(
      'ALTER TABLE `stock_opname_sessions` ADD CONSTRAINT `fk_opname_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
  }
  if (!(await constraintExists('stock_opname_sessions', 'fk_opname_approved_by'))) {
    await pool.query(
      'ALTER TABLE `stock_opname_sessions` ADD CONSTRAINT `fk_opname_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
  }
  if (!(await constraintExists('stock_opname_sessions', 'fk_opname_rejected_by'))) {
    await pool.query(
      'ALTER TABLE `stock_opname_sessions` ADD CONSTRAINT `fk_opname_rejected_by` FOREIGN KEY (`rejected_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE'
    );
  }

  if (!(await columnExists('stock_opname_items', 'balance_version_snapshot'))) {
    await pool.query(
      'ALTER TABLE `stock_opname_items` ADD COLUMN `balance_version_snapshot` INT UNSIGNED NULL AFTER `warehouse_area_id`'
    );
    console.log('[Migration 003] Added column stock_opname_items.balance_version_snapshot.');
  }

  if (!(await indexExists('stock_opname_items', 'uq_opname_session_item_area'))) {
    await pool.query(
      'ALTER TABLE `stock_opname_items` ADD CONSTRAINT `uq_opname_session_item_area` UNIQUE (`session_id`, `item_id`, `warehouse_area_id`)'
    );
    console.log('[Migration 003] Added unique constraint uq_opname_session_item_area.');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`stock_opname_approvals\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`session_id\` INT UNSIGNED NOT NULL,
      \`decision\` ENUM('approved', 'rejected') NOT NULL,
      \`decided_by\` INT UNSIGNED NOT NULL,
      \`reason\` TEXT NULL,
      \`adjusted_items_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`conflict_details\` TEXT NULL,
      \`decided_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_soa_session\` (\`session_id\`, \`decided_at\`),
      KEY \`idx_soa_decided_by\` (\`decided_by\`),
      CONSTRAINT \`fk_soa_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`stock_opname_sessions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_soa_decided_by\` FOREIGN KEY (\`decided_by\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 5. Password Reset OTPs & Anti-Enumeration Rate Limits
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`password_reset_otps\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`email\` VARCHAR(100) NOT NULL,
      \`otp_hash\` VARCHAR(128) NOT NULL,
      \`otp_salt\` VARCHAR(64) NOT NULL,
      \`attempts\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`max_attempts\` TINYINT UNSIGNED NOT NULL DEFAULT 5,
      \`expires_at\` DATETIME NOT NULL,
      \`last_sent_at\` DATETIME NOT NULL,
      \`resend_available_at\` DATETIME NOT NULL,
      \`verified_at\` DATETIME NULL,
      \`reset_token_hash\` VARCHAR(128) NULL,
      \`reset_token_expires_at\` DATETIME NULL,
      \`used_at\` DATETIME NULL,
      \`invalidated_at\` DATETIME NULL,
      \`request_ip\` VARCHAR(45) NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_pro_user_active\` (\`user_id\`, \`used_at\`, \`invalidated_at\`),
      KEY \`idx_pro_email_sent\` (\`email\`, \`last_sent_at\`),
      KEY \`idx_pro_expires\` (\`expires_at\`),
      CONSTRAINT \`fk_pro_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`password_reset_rate_limits\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`email_hash\` VARCHAR(128) NOT NULL,
      \`request_ip\` VARCHAR(45) NOT NULL,
      \`action\` ENUM('forgot', 'resend', 'verify') NOT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_prrl_email_time\` (\`email_hash\`, \`action\`, \`created_at\`),
      KEY \`idx_prrl_ip_time\` (\`request_ip\`, \`action\`, \`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 6. Permission seed & migration record
  await pool.query(`
    INSERT IGNORE INTO \`permissions\` (\`code\`, \`name\`, \`module\`) VALUES
      ('opname.approve', 'Setujui / Tolak Penyesuaian Stock Opname', 'opname')
  `);

  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r JOIN \`permissions\` p ON p.code = 'opname.approve'
    WHERE r.code = 'admin'
  `);

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES ('003_phase02_inventory_approval_otp')`
  );
}

async function applyMigration004() {
  // Normalize whitespace-only barcodes to NULL while preserving leading zeros and existing rows
  await pool.query(
    `UPDATE \`items\` SET \`barcode\` = NULL WHERE \`barcode\` IS NOT NULL AND TRIM(\`barcode\`) = ''`
  );

  if (!(await indexExists('items', 'uq_items_barcode'))) {
    const [dups] = await pool.query(
      `SELECT \`barcode\`, COUNT(*) AS cnt
       FROM \`items\`
       WHERE \`barcode\` IS NOT NULL
       GROUP BY \`barcode\`
       HAVING cnt > 1`
    );
    if (dups.length > 0) {
      const sample = dups.map((d) => `${d.barcode} (${d.cnt}x)`).join(', ');
      throw new Error(
        `Tidak dapat menerapkan UNIQUE constraint pada items.barcode karena terdapat barcode duplikat: ${sample}`
      );
    }

    if (await indexExists('items', 'idx_items_barcode')) {
      await pool.query('DROP INDEX `idx_items_barcode` ON `items`');
    }

    await pool.query('ALTER TABLE `items` ADD UNIQUE KEY `uq_items_barcode` (`barcode`)');
    console.log('[Migration 004] Applied UNIQUE KEY uq_items_barcode on items.barcode (NULL allowed).');
  }

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES ('004_unique_item_barcode')`
  );
}

async function applyMigration005() {
  // 1. Add profile metadata, avatar, and real last-login columns to users
  const profileUserColumns = [
    { name: 'avatar_filename', def: 'VARCHAR(120) NULL AFTER `area_gudang`' },
    { name: 'avatar_mime', def: 'VARCHAR(50) NULL AFTER `avatar_filename`' },
    { name: 'avatar_updated_at', def: 'DATETIME NULL AFTER `avatar_mime`' },
    { name: 'last_login_at', def: 'DATETIME NULL AFTER `avatar_updated_at`' },
    { name: 'last_login_ip', def: 'VARCHAR(45) NULL AFTER `last_login_at`' },
    { name: 'last_login_user_agent', def: 'VARCHAR(255) NULL AFTER `last_login_ip`' }
  ];

  for (const col of profileUserColumns) {
    if (!(await columnExists('users', col.name))) {
      await pool.query(`ALTER TABLE \`users\` ADD COLUMN \`${col.name}\` ${col.def}`);
      console.log(`[Migration 005] Added column users.${col.name}.`);
    }
  }

  // 2. Create per-user application preferences table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`user_preferences\` (
      \`user_id\` INT UNSIGNED NOT NULL,
      \`date_format\` ENUM('DD_MMM_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD') NOT NULL DEFAULT 'DD_MMM_YYYY',
      \`rows_per_page\` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
      \`in_app_notifications\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`user_id\`),
      CONSTRAINT \`fk_user_preferences_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Create email change verification requests table (used when SMTP is configured)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`email_change_requests\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`new_email\` VARCHAR(100) NOT NULL,
      \`otp_hash\` VARCHAR(128) NOT NULL,
      \`otp_salt\` VARCHAR(64) NOT NULL,
      \`attempt_count\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`max_attempts\` TINYINT UNSIGNED NOT NULL DEFAULT 5,
      \`expires_at\` DATETIME NOT NULL,
      \`verified_at\` DATETIME NULL,
      \`invalidated_at\` DATETIME NULL,
      \`request_ip\` VARCHAR(45) NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_ecr_user_active\` (\`user_id\`, \`verified_at\`, \`invalidated_at\`),
      KEY \`idx_ecr_expires\` (\`expires_at\`),
      CONSTRAINT \`fk_ecr_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES ('005_account_profile_preferences')`
  );
}

async function applyMigration006() {
  // 1. Add classification and variant to items
  if (!(await columnExists('items', 'classification'))) {
    await pool.query(
      `ALTER TABLE \`items\` ADD COLUMN \`classification\` ENUM('RM', 'WIP', 'FG', 'NG') NULL AFTER \`category_id\``
    );
    console.log('[Migration 006] Added column items.classification.');
  }
  if (!(await columnExists('items', 'variant'))) {
    await pool.query(
      `ALTER TABLE \`items\` ADD COLUMN \`variant\` VARCHAR(50) NULL DEFAULT '-' AFTER \`classification\``
    );
    console.log('[Migration 006] Added column items.variant.');
  }

  // 2. Units: LEMBAR and ROLL
  await pool.query(`
    INSERT IGNORE INTO \`units\` (\`code\`, \`name\`, \`allow_decimal\`, \`decimal_precision\`, \`is_active\`)
    VALUES
      ('LEMBAR', 'Lembar', 0, 0, 1),
      ('ROLL', 'Roll', 0, 0, 1)
  `);

  // 3. Rack areas for warehouses
  const rackAreas = [
    { warehouse_id: 1, code: 'GDG-UTM-RA1', name: 'Rak A1' },
    { warehouse_id: 1, code: 'GDG-UTM-RA2', name: 'Rak A2' },
    { warehouse_id: 1, code: 'GDG-UTM-RA3', name: 'Rak A3' },
    { warehouse_id: 1, code: 'GDG-UTM-RB1', name: 'Rak B1' },
    { warehouse_id: 1, code: 'GDG-UTM-RB2', name: 'Rak B2' },
    { warehouse_id: 1, code: 'GDG-UTM-RC1', name: 'Rak C1' },
    { warehouse_id: 1, code: 'GDG-UTM-RC2', name: 'Rak C2' },
    { warehouse_id: 1, code: 'GDG-UTM-RC3', name: 'Rak C3' },
    { warehouse_id: 1, code: 'GDG-UTM-RD1', name: 'Rak D1' },
    { warehouse_id: 2, code: 'GDG-BB-RA1', name: 'Rak A1' },
    { warehouse_id: 2, code: 'GDG-BB-RA3', name: 'Rak A3' },
    { warehouse_id: 2, code: 'GDG-BB-RB1', name: 'Rak B1' },
    { warehouse_id: 2, code: 'GDG-BB-RB2', name: 'Rak B2' },
    { warehouse_id: 3, code: 'GDG-SPR-RC1', name: 'Rak C1' },
    { warehouse_id: 3, code: 'GDG-SPR-RC2', name: 'Rak C2' },
    { warehouse_id: 3, code: 'GDG-SPR-RD1', name: 'Rak D1' },
    { warehouse_id: 3, code: 'GDG-SPR-RD2', name: 'Rak D2' }
  ];

  for (const r of rackAreas) {
    const [existing] = await pool.query(
      'SELECT id FROM warehouse_areas WHERE warehouse_id = ? AND name = ?',
      [r.warehouse_id, r.name]
    );
    if (existing.length === 0) {
      await pool.query(
        'INSERT INTO warehouse_areas (warehouse_id, code, name, is_active) VALUES (?, ?, ?, 1)',
        [r.warehouse_id, r.code, r.name]
      );
    }
  }

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES ('006_detail_opname_refinement')`
  );
}

async function applyMigration007() {
  // 1. Add pic_operator_id column to stock_opname_sessions
  if (!(await columnExists('stock_opname_sessions', 'pic_operator_id'))) {
    await pool.query(
      `ALTER TABLE \`stock_opname_sessions\`
       ADD COLUMN \`pic_operator_id\` INT UNSIGNED NULL AFTER \`warehouse_id\`,
       ADD CONSTRAINT \`fk_opname_pic_operator\` FOREIGN KEY (\`pic_operator_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE`
    );
    console.log('[Migration 007] Added column stock_opname_sessions.pic_operator_id.');
  }

  // 2. Create stock_opname_session_areas table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`stock_opname_session_areas\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`session_id\` INT UNSIGNED NOT NULL,
      \`warehouse_area_id\` INT UNSIGNED NOT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_opname_session_area\` (\`session_id\`, \`warehouse_area_id\`),
      KEY \`idx_osa_area\` (\`warehouse_area_id\`),
      CONSTRAINT \`fk_osa_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`stock_opname_sessions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_osa_area\` FOREIGN KEY (\`warehouse_area_id\`) REFERENCES \`warehouse_areas\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Create stock_opname_session_members table
  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`stock_opname_session_members\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`session_id\` INT UNSIGNED NOT NULL,
      \`user_id\` INT UNSIGNED NOT NULL,
      \`role_in_team\` VARCHAR(50) NOT NULL DEFAULT 'member',
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_opname_member\` (\`session_id\`, \`user_id\`),
      KEY \`idx_osm_user\` (\`user_id\`),
      CONSTRAINT \`fk_osm_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`stock_opname_sessions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_osm_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 4. Initial Seed for inventory_balances from existing stock_opname_items & master items
  await pool.query(`
    INSERT IGNORE INTO \`inventory_balances\` (\`item_id\`,\`warehouse_area_id\`, \`quantity\`, \`version\`, \`last_adjusted_at\`)
    SELECT DISTINCT oi.item_id, oi.warehouse_area_id, oi.system_qty, 1, NOW()
    FROM \`stock_opname_items\` oi
    WHERE oi.warehouse_area_id IS NOT NULL
  `);

  // 5. Backfill default_warehouse_id & default_area_id on items based on inventory_balances
  await pool.query(`
    UPDATE \`items\` i
    JOIN \`inventory_balances\` ib ON ib.item_id = i.id
    JOIN \`warehouse_areas\` wa ON wa.id = ib.warehouse_area_id
    SET i.default_warehouse_id = wa.warehouse_id,
        i.default_area_id = wa.id
    WHERE i.default_warehouse_id IS NULL
  `);

  // 6. Backfill session areas from stock_opname_items
  await pool.query(`
    INSERT IGNORE INTO \`stock_opname_session_areas\` (\`session_id\`, \`warehouse_area_id\`)
    SELECT DISTINCT oi.session_id, oi.warehouse_area_id
    FROM \`stock_opname_items\` oi
    WHERE oi.warehouse_area_id IS NOT NULL
  `);

  // 7. Backfill pic_operator_id on stock_opname_sessions
  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    JOIN \`users\` u ON u.name = 'Rizki Pratama'
    SET s.pic_operator_id = u.id
    WHERE s.pic_operator_id IS NULL AND s.id = 1
  `);
  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    JOIN \`users\` u ON u.name = 'Siti Nuraeni'
    SET s.pic_operator_id = u.id
    WHERE s.pic_operator_id IS NULL AND s.id = 2
  `);
  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    JOIN \`users\` u ON u.name = 'Dewi Lestari'
    SET s.pic_operator_id = u.id
    WHERE s.pic_operator_id IS NULL AND s.id = 3
  `);
  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    JOIN \`users\` u ON u.name = 'Dika Saputra'
    SET s.pic_operator_id = u.id
    WHERE s.pic_operator_id IS NULL AND s.id = 4
  `);
  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    JOIN \`users\` u ON u.name = 'Andi Saputra'
    SET s.pic_operator_id = u.id
    WHERE s.pic_operator_id IS NULL AND s.id = 5
  `);

  await pool.query(`
    UPDATE \`stock_opname_sessions\` s
    CROSS JOIN (
      SELECT id FROM \`users\` WHERE role = 'operator' AND is_active = 1 ORDER BY id ASC LIMIT 1
    ) op
    SET s.pic_operator_id = op.id
    WHERE s.pic_operator_id IS NULL
  `);

  // 8. Backfill PIC into stock_opname_session_members
  await pool.query(`
    INSERT IGNORE INTO \`stock_opname_session_members\` (\`session_id\`, \`user_id\`, \`role_in_team\`)
    SELECT s.id, s.pic_operator_id, 'pic'
    FROM \`stock_opname_sessions\` s
    WHERE s.pic_operator_id IS NOT NULL
  `);

  // 9. RBAC Alignment: opname.approve strictly restricted to Pimpinan
  await pool.query(`
    DELETE rp FROM \`role_permissions\` rp
    JOIN \`roles\` r ON r.id = rp.role_id
    JOIN \`permissions\` p ON p.id = rp.permission_id
    WHERE r.code IN ('admin', 'operator') AND p.code = 'opname.approve'
  `);

  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r JOIN \`permissions\` p ON p.code = 'opname.approve'
    WHERE r.code = 'pimpinan'
  `);

  await pool.query(`
    INSERT IGNORE INTO \`role_permissions\` (\`role_id\`, \`permission_id\`)
    SELECT r.id, p.id FROM \`roles\` r JOIN \`permissions\` p ON p.code IN ('opname.manage', 'opname.view')
    WHERE r.code = 'operator'
  `);

  await pool.query(
    `INSERT IGNORE INTO \`schema_migrations\` (\`migration_name\`) VALUES ('007_phase03_core_stock_opname')`
  );
  console.log('[Migration 007] Core Stock Opname schema, multi-area & team assignment applied.');
}

async function runMigrations() {
  console.log('[Migration] Running idempotent schema migrations for acm_authentication...');
  await applyMigration001();
  await applyMigration002();
  await applyMigration003();
  await applyMigration004();
  await applyMigration005();
  await applyMigration006();
  await applyMigration007();
  console.log('[Migration] All migrations (001 through 007) verified and up to date.');
}

if (require.main === module) {
  runMigrations()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[Migration] Error:', err);
      process.exit(1);
    });
}

module.exports = { runMigrations };
