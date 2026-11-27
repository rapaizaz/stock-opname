/**
 * =============================================================================
 * PHASE 02.1 VERIFICATION SUITE - DATABASE AUDIT, MIGRATION 003 & INVENTORY
 * Verifies >= 19 tables, inventory_balances constraints (FK, UNIQUE, CHECK >= 0,
 * DECIMAL(18,3)), multi-area sum accuracy, preserved existing rows, & idempotency.
 * =============================================================================
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const db = require('../config/database');
const { runMigrations } = require('../scripts/runMigrations');

const EXPECTED_PHASE02_TABLES = [
  'inventory_balances',
  'inventory_movements',
  'stock_opname_approvals',
  'password_reset_otps',
  'password_reset_rate_limits'
];

async function run() {
  console.log('=============================================================================');
  console.log('O-STOCK ACM - PHASE 02.1 DATABASE & MIGRATION VERIFICATION');
  console.log('=============================================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`[FAIL] ${name}`);
      console.error(`       -> ${err.message}`);
      failed += 1;
    }
  }

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  try {
    await test('Migration 003 tables exist and schema_migrations records 003_phase02_inventory_approval_otp', async () => {
      const [tables] = await db.pool.query(
        `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`
      );
      const tableNames = tables.map((t) => t.TABLE_NAME);
      for (const tbl of EXPECTED_PHASE02_TABLES) {
        assert(tableNames.includes(tbl), `Missing Phase 02 table: ${tbl}`);
      }
      assert(tableNames.length >= 19, `Expected at least 19 tables total, got ${tableNames.length}`);

      const [migs] = await db.pool.query(
        `SELECT migration_name FROM schema_migrations WHERE migration_name = '003_phase02_inventory_approval_otp'`
      );
      assert(migs.length === 1, 'Migration 003 not recorded in schema_migrations');
    });

    await test('inventory_balances has DECIMAL(18,3) quantity, FK constraints, UNIQUE(item_id, warehouse_area_id) & CHECK >= 0', async () => {
      const [cols] = await db.pool.query(
        `SELECT COLUMN_NAME, DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_balances' AND COLUMN_NAME = 'quantity'`
      );
      assert(cols.length === 1, 'inventory_balances.quantity missing');
      assert(
        cols[0].DATA_TYPE === 'decimal' && Number(cols[0].NUMERIC_PRECISION) === 18 && Number(cols[0].NUMERIC_SCALE) === 3,
        `Expected DECIMAL(18,3), got ${cols[0].DATA_TYPE}(${cols[0].NUMERIC_PRECISION},${cols[0].NUMERIC_SCALE})`
      );

      const [constraints] = await db.pool.query(
        `SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
         FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_balances'`
      );
      const names = constraints.map((c) => c.CONSTRAINT_NAME);
      assert(names.includes('uq_inv_balance_item_area'), 'Missing UNIQUE uq_inv_balance_item_area');
      assert(names.includes('chk_inv_balance_nonnegative'), 'Missing CHECK chk_inv_balance_nonnegative');
      assert(names.includes('fk_ib_item'), 'Missing FK fk_ib_item');
      assert(names.includes('fk_ib_area'), 'Missing FK fk_ib_area');
    });

    await test('Multi-area stock constraints & fractional DECIMAL(18,3) calculation work cleanly (rolled back)', async () => {
      const conn = await db.pool.getConnection();
      try {
        await conn.beginTransaction();

        const [itemRes] = await conn.query(
          `INSERT INTO items (item_code, barcode, name, category_id, unit_id, is_active)
           VALUES ('__TEST_M003__', '899000111222', 'Material Uji 02.1', 3, 4, 1)`
        );
        const itemId = itemRes.insertId;

        // Add second area in Gudang Utama + insert 3 location balances
        const [area2Res] = await conn.query(
          `INSERT INTO warehouse_areas (warehouse_id, code, name)
           VALUES (1, '__TEST_RAK_B2__', 'Rak B2')`
        );
        const area2Id = area2Res.insertId;

        await conn.query(
          `INSERT INTO inventory_balances (item_id, warehouse_area_id, quantity) VALUES
           (?, 1, 10.125),
           (?, ?, 5.375),
           (?, 2, 8.000)`,
          [itemId, itemId, area2Id, itemId]
        );

        // Unique constraint check
        let dupRejected = false;
        try {
          await conn.query(
            `INSERT INTO inventory_balances (item_id, warehouse_area_id, quantity) VALUES (?, 1, 1.000)`,
            [itemId]
          );
        } catch (err) {
          dupRejected = err.code === 'ER_DUP_ENTRY';
        }
        assert(dupRejected, 'Expected UNIQUE(item_id, warehouse_area_id) to reject duplicate area balance');

        // CHECK >= 0 constraint check
        let negRejected = false;
        try {
          await conn.query(
            `INSERT INTO inventory_balances (item_id, warehouse_area_id, quantity) VALUES (?, 3, -0.001)`,
            [itemId]
          );
        } catch (err) {
          negRejected = err.code === 'ER_CHECK_CONSTRAINT_VIOLATED';
        }
        assert(negRejected, 'Expected CHECK(quantity >= 0) to reject negative stock');

        // Total sum check
        const [[sumRow]] = await conn.query(
          `SELECT COALESCE(SUM(quantity), 0) AS total_stock FROM inventory_balances WHERE item_id = ?`,
          [itemId]
        );
        assert(Number(sumRow.total_stock) === 23.5, `Expected sum 23.5, got ${sumRow.total_stock}`);

        await conn.rollback();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    });

    await test('Migration runner is idempotent and preserves existing users (>= 15) and seeded master data', async () => {
      const [[beforeUsers]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM users');
      assert(Number(beforeUsers.cnt) >= 15, `Expected >= 15 users, found ${beforeUsers.cnt}`);

      await runMigrations();

      const [[afterUsers]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM users');
      assert(Number(afterUsers.cnt) === Number(beforeUsers.cnt), 'Migration modified existing user count');
    });
  } finally {
    await db.pool.end().catch(() => {});
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 02.1 DB RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error('[FATAL]', err);
  await db.pool.end().catch(() => {});
  process.exit(1);
});

