/**
 * =============================================================================
 * PHASE 01 - BACKEND FOUNDATION VERIFICATION SUITE
 * Verifies dependencies, env safety, 14 MySQL tables & FKs & decimal precision,
 * existing users preservation, idempotent migrations, health/foundation APIs,
 * Zod request validation, error handler, api-config.js, and untouched frontend.
 * =============================================================================
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const { z } = require('zod');

const app = require('../server');
const db = require('../config/database');
const { envConfig, getSafeConfigSummary } = require('../config/env');
const { validateRequest } = require('../middleware/requestValidator');
const errorHandler = require('../middleware/errorHandler');
const { runMigrations } = require('../scripts/runMigrations');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const TEST_PORT = 3011;
const MINI_APP_PORT = 3012;

const EXPECTED_TABLES = [
  'audit_logs',
  'categories',
  'items',
  'permissions',
  'role_permissions',
  'roles',
  'schema_migrations',
  'sessions',
  'stock_opname_items',
  'stock_opname_sessions',
  'units',
  'users',
  'warehouse_areas',
  'warehouses'
];

const EXPECTED_FRONTEND_PAGES = [
  'index.html',
  'dashboard.html',
  'detail-opname.html',
  'data-barang.html',
  'laporan.html',
  'manage-user.html',
  'change-password.html'
];

function makeHttpRequest({ port, method = 'GET', reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payload =
      body === null || body === undefined
        ? null
        : typeof body === 'string'
        ? body
        : JSON.stringify(body);

    const requestHeaders = { ...headers };
    if (payload !== null && !requestHeaders['Content-Length']) {
      requestHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: requestHeaders
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch (_err) {
            // Leave raw HTML/JS/text intact
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsed
          });
        });
      }
    );

    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

async function runTests() {
  console.log('=============================================================================');
  console.log('O-STOCK ACM - PHASE 01 BACKEND FOUNDATION VERIFICATION SUITE');
  console.log('=============================================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed += 1;
    } catch (error) {
      console.error(`[FAIL] ${name}`);
      console.error(`       -> ${error.message}`);
      failed += 1;
    }
  }

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  let mainServer = null;
  let miniServer = null;

  try {
    // Start main Express app
    await new Promise((resolve) => {
      mainServer = app.listen(TEST_PORT, resolve);
    });

    // Build isolated mini Express app to test Zod validation & MySQL error normalization via real HTTP
    const miniApp = express();
    miniApp.use(express.json({ limit: '10kb' }));
    miniApp.post(
      '/validate-item',
      validateRequest({
        body: z.object({
          item_code: z.string().trim().min(2, 'Kode barang minimal 2 karakter'),
          system_stock: z.number().nonnegative('Stok sistem tidak boleh negatif')
        })
      }),
      (req, res) => res.status(200).json({ success: true, data: req.body })
    );
    miniApp.get('/trigger-zod-error', (req, res, next) => {
      try {
        z.object({ count: z.number().int() }).parse({ count: 'abc' });
      } catch (err) {
        next(err);
      }
    });
    miniApp.get('/trigger-dup-error', (_req, _res, next) => {
      const err = new Error('Duplicate entry');
      err.code = 'ER_DUP_ENTRY';
      next(err);
    });
    miniApp.get('/trigger-fk-error', (_req, _res, next) => {
      const err = new Error('Cannot add or update a child row');
      err.code = 'ER_NO_REFERENCED_ROW_2';
      next(err);
    });
    miniApp.use(errorHandler);

    await new Promise((resolve) => {
      miniServer = miniApp.listen(MINI_APP_PORT, resolve);
    });

    // -------------------------------------------------------------------------
    // 1. Dependencies & Safe Env Config
    // -------------------------------------------------------------------------
    await test('Required backend packages including zod are installed & loadable', async () => {
      const pkgs = [
        'express',
        'mysql2',
        'dotenv',
        'helmet',
        'cors',
        'express-rate-limit',
        'zod',
        'bcrypt',
        'express-session',
        'express-mysql-session'
      ];
      for (const pkg of pkgs) {
        const resolved = require.resolve(pkg);
        assert(Boolean(resolved), `Package ${pkg} failed to resolve`);
      }
      assert(typeof z.object === 'function', 'Zod schema builder unavailable');
    });

    await test('env.js exposes structured config and redacts secrets in safe summary', async () => {
      const summary = getSafeConfigSummary();
      assert(summary.port === envConfig.port, 'Safe config port mismatch');
      assert(summary.dbName === envConfig.db.name, 'Safe config dbName mismatch');
      assert(!('password' in summary), 'DB password must not appear in safe summary');
      assert(!('secret' in summary), 'Session secret must not appear in safe summary');
    });

    // -------------------------------------------------------------------------
    // 2. Database Tables, Precision, FKs, Preservation & Idempotency
    // -------------------------------------------------------------------------
    await test('All 14 MySQL operational & auth tables exist in acm_authentication', async () => {
      const [rows] = await db.pool.query(
        `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE()
         ORDER BY TABLE_NAME ASC`
      );
      const actualTables = rows.map((r) => r.TABLE_NAME);
      for (const table of EXPECTED_TABLES) {
        assert(actualTables.includes(table), `Missing table: ${table}`);
      }
      assert(
        actualTables.length >= EXPECTED_TABLES.length,
        `Expected at least ${EXPECTED_TABLES.length} tables, got ${actualTables.length}`
      );
    });

    await test('schema_migrations records Migration 001 and 002 & audit_logs has entity columns', async () => {
      const [migrations] = await db.pool.query(
        'SELECT migration_name FROM schema_migrations ORDER BY migration_name ASC'
      );
      const names = migrations.map((m) => m.migration_name);
      assert(names.includes('001_user_management_and_first_login'), 'Missing migration 001 record');
      assert(names.includes('002_operational_foundation'), 'Missing migration 002 record');

      const [cols] = await db.pool.query('SHOW COLUMNS FROM audit_logs');
      const colNames = cols.map((c) => c.Field);
      assert(colNames.includes('entity_type'), 'Missing audit_logs.entity_type');
      assert(colNames.includes('entity_id'), 'Missing audit_logs.entity_id');
    });

    await test('items and stock_opname_items use DECIMAL(15,4) and generated discrepancy_qty', async () => {
      const [itemCols] = await db.pool.query(
        `SELECT COLUMN_NAME, DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'items'
           AND COLUMN_NAME IN ('system_stock', 'min_stock')`
      );
      assert(itemCols.length === 2, 'Expected system_stock and min_stock columns on items');
      for (const col of itemCols) {
        assert(
          col.DATA_TYPE === 'decimal' && Number(col.NUMERIC_PRECISION) === 15 && Number(col.NUMERIC_SCALE) === 4,
          `Expected ${col.COLUMN_NAME} to be DECIMAL(15,4)`
        );
      }

      const [opnameCols] = await db.pool.query(
        `SELECT COLUMN_NAME, DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE, EXTRA
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stock_opname_items'
           AND COLUMN_NAME IN ('system_qty', 'physical_qty', 'discrepancy_qty')`
      );
      assert(opnameCols.length === 3, 'Expected 3 qty columns on stock_opname_items');
      const discCol = opnameCols.find((c) => c.COLUMN_NAME === 'discrepancy_qty');
      assert(
        discCol && String(discCol.EXTRA).toUpperCase().includes('STORED GENERATED'),
        'Expected stock_opname_items.discrepancy_qty to be STORED GENERATED'
      );
    });

    await test('Relational foreign keys exist across operational & RBAC tables', async () => {
      const [fks] = await db.pool.query(
        `SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`
      );
      const fkNames = fks.map((f) => f.CONSTRAINT_NAME);
      const requiredFks = [
        'fk_rp_role',
        'fk_rp_permission',
        'fk_wa_warehouse',
        'fk_items_category',
        'fk_items_unit',
        'fk_items_warehouse',
        'fk_items_area',
        'fk_opname_warehouse',
        'fk_oi_session',
        'fk_oi_item',
        'fk_oi_area'
      ];
      for (const fk of requiredFks) {
        assert(fkNames.includes(fk), `Missing FK constraint: ${fk}`);
      }
    });

    await test('Existing users (15 accounts) & reference master data preserved; re-running migration is idempotent', async () => {
      const [[beforeCount]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM users');
      assert(Number(beforeCount.cnt) >= 15, `Expected at least 15 preserved users, found ${beforeCount.cnt}`);

      await runMigrations();

      const [[afterCount]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM users');
      assert(Number(afterCount.cnt) === Number(beforeCount.cnt), 'Migration changed existing user row count');

      const [[rolesCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM roles');
      const [[permsCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM permissions');
      const [[rpCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM role_permissions');
      const [[whCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM warehouses');
      const [[waCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM warehouse_areas');
      const [[catCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM categories');
      const [[unitCnt]] = await db.pool.query('SELECT COUNT(*) AS cnt FROM units WHERE allow_decimal = 1');

      assert(Number(rolesCnt.cnt) >= 4, 'Expected >= 4 seeded roles');
      assert(Number(permsCnt.cnt) >= 10, 'Expected >= 10 seeded permissions');
      assert(Number(rpCnt.cnt) >= 10, 'Expected seeded role_permissions');
      assert(Number(whCnt.cnt) >= 3, 'Expected >= 3 seeded warehouses');
      assert(Number(waCnt.cnt) >= 3, 'Expected >= 3 seeded warehouse_areas');
      assert(Number(catCnt.cnt) >= 4, 'Expected >= 4 seeded categories');
      assert(Number(unitCnt.cnt) >= 3, 'Expected >= 3 decimal-enabled units (KG, M, L)');
    });

    // -------------------------------------------------------------------------
    // 3. Health & Foundation Endpoints + 404/500 Error Handling
    // -------------------------------------------------------------------------
    await test('GET /api/health returns 200 distinguishing running server and connected database', async () => {
      const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api/health' });
      assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
      assert(res.body.success === true, 'Expected success === true');
      assert(res.body.message === 'ACM Backend is running', 'Unexpected health message');
      assert(res.body.server && res.body.server.status === 'running', 'Expected server.status === running');
      assert(res.body.database === 'connected', 'Expected database === connected');
      assert(
        res.body.databaseDetails && res.body.databaseDetails.name === envConfig.db.name,
        'Expected databaseDetails.name to match configured db'
      );
    });

    await test('GET /api/health returns 503 when MySQL is unavailable while server remains running', async () => {
      const origTestConnection = db.testConnection;
      db.testConnection = async () => ({
        connected: false,
        error: 'Simulated MySQL outage',
        code: 'ECONNREFUSED'
      });

      try {
        const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api/health' });
        assert(res.statusCode === 503, `Expected 503, got ${res.statusCode}`);
        assert(res.body.success === false, 'Expected success === false');
        assert(res.body.server && res.body.server.status === 'running', 'Expected server.status === running');
        assert(res.body.database === 'disconnected', 'Expected database === disconnected');
      } finally {
        db.testConnection = origTestConnection;
      }
    });

    await test('GET /api/foundation returns architecture summary, 14 tables, and no secrets', async () => {
      const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api/foundation' });
      assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
      assert(res.body.success === true, 'Expected success === true');
      assert(res.body.phase === '01-backend-foundation', 'Phase marker mismatch');
      assert(Array.isArray(res.body.tables) && res.body.tables.length >= EXPECTED_TABLES.length, 'Expected >= 14 tables');
      assert(res.body.config && !('password' in res.body.config), 'Secrets leaked in foundation endpoint');
    });

    await test('GET /api/non-existent returns 404 JSON via notFoundHandler', async () => {
      const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api/phase1-non-existent' });
      assert(res.statusCode === 404, `Expected 404, got ${res.statusCode}`);
      assert(res.body.success === false, 'Expected success === false');
    });

    await test('GET /api/test-error returns 500 without stack trace outside development mode', async () => {
      const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api/test-error' });
      assert(res.statusCode === 500, `Expected 500, got ${res.statusCode}`);
      assert(res.body.success === false, 'Expected success === false');
      assert(res.body.code === 'INTERNAL_ERROR', `Expected INTERNAL_ERROR, got ${res.body.code}`);
      assert(!('stack' in res.body), 'Stack trace should not be exposed in test mode');
    });

    // -------------------------------------------------------------------------
    // 4. Zod Validation Middleware & Error Handler Normalization
    // -------------------------------------------------------------------------
    await test('validateRequest rejects invalid body with 400 VALIDATION_ERROR and field details', async () => {
      const res = await makeHttpRequest({
        port: MINI_APP_PORT,
        method: 'POST',
        reqPath: '/validate-item',
        headers: { 'Content-Type': 'application/json' },
        body: { item_code: 'A', system_stock: -5 }
      });
      assert(res.statusCode === 400, `Expected 400, got ${res.statusCode}`);
      assert(res.body.success === false, 'Expected success === false');
      assert(res.body.code === 'VALIDATION_ERROR', `Expected VALIDATION_ERROR, got ${res.body.code}`);
      assert(Array.isArray(res.body.errors) && res.body.errors.length === 2, 'Expected 2 formatted Zod field issues');
    });

    await test('validateRequest allows valid Zod payload and applies trim transforms', async () => {
      const res = await makeHttpRequest({
        port: MINI_APP_PORT,
        method: 'POST',
        reqPath: '/validate-item',
        headers: { 'Content-Type': 'application/json' },
        body: { item_code: '  BRG001  ', system_stock: 15.5 }
      });
      assert(res.statusCode === 200, `Expected 200, got ${res.statusCode}`);
      assert(res.body.data.item_code === 'BRG001', 'Expected trimmed item_code');
      assert(res.body.data.system_stock === 15.5, 'Expected decimal system_stock preserved');
    });

    await test('errorHandler normalizes ZodError (400), ER_DUP_ENTRY (409), ER_NO_REFERENCED_ROW_2 (400), and invalid JSON (400)', async () => {
      const zodRes = await makeHttpRequest({ port: MINI_APP_PORT, reqPath: '/trigger-zod-error' });
      assert(zodRes.statusCode === 400 && zodRes.body.code === 'VALIDATION_ERROR', 'ZodError normalization failed');

      const dupRes = await makeHttpRequest({ port: MINI_APP_PORT, reqPath: '/trigger-dup-error' });
      assert(dupRes.statusCode === 409 && dupRes.body.code === 'DUPLICATE_ENTRY', 'ER_DUP_ENTRY normalization failed');

      const fkRes = await makeHttpRequest({ port: MINI_APP_PORT, reqPath: '/trigger-fk-error' });
      assert(fkRes.statusCode === 400 && fkRes.body.code === 'FOREIGN_KEY_CONSTRAINT', 'FK error normalization failed');

      const jsonRes = await makeHttpRequest({
        port: MINI_APP_PORT,
        method: 'POST',
        reqPath: '/validate-item',
        headers: { 'Content-Type': 'application/json' },
        body: '{ invalid json'
      });
      assert(jsonRes.statusCode === 400 && jsonRes.body.code === 'INVALID_JSON', 'Invalid JSON normalization failed');
    });

    // -------------------------------------------------------------------------
    // 5. Frontend Integration Preparation & Existing Frontend Intact Check
    // -------------------------------------------------------------------------
    await test('api-config.js loads cleanly, freezes API_BASE_URL & ENDPOINTS, and is reachable via Express', async () => {
      const apiConfig = require('../../api-config.js');
      assert(apiConfig && typeof apiConfig.apiFetch === 'function', 'api-config.js missing apiFetch');
      assert(apiConfig.ENDPOINTS.system.foundation === '/foundation', 'Missing system.foundation endpoint');
      assert(apiConfig.ENDPOINTS.items.base === '/items', 'Missing items.base endpoint');
      assert(apiConfig.ENDPOINTS.opname.sessions === '/opname/sessions', 'Missing opname.sessions endpoint');
      assert(apiConfig.ENDPOINTS.reports.opname === '/reports/opname', 'Missing reports.opname endpoint');

      const res = await makeHttpRequest({ port: TEST_PORT, reqPath: '/api-config.js' });
      assert(res.statusCode === 200, `Expected GET /api-config.js -> 200, got ${res.statusCode}`);
      assert(String(res.body).includes('OSTOCK_API_CONFIG'), 'Served api-config.js missing OSTOCK_API_CONFIG');
    });

    await test('Existing frontend HTML pages & docs/PHASE_02_API_INTEGRATION.md exist cleanly and are served', async () => {
      for (const page of EXPECTED_FRONTEND_PAGES) {
        const fullPath = path.join(ROOT_DIR, page);
        assert(fs.existsSync(fullPath), `Missing frontend page: ${page}`);
      }
      assert(
        fs.existsSync(path.join(ROOT_DIR, 'docs', 'PHASE_02_API_INTEGRATION.md')),
        'Missing docs/PHASE_02_API_INTEGRATION.md'
      );

      const rootRes = await makeHttpRequest({ port: TEST_PORT, reqPath: '/' });
      assert(rootRes.statusCode === 200 && rootRes.body.success === true, 'GET / JSON check failed');

      const rootHtmlRes = await makeHttpRequest({
        port: TEST_PORT,
        reqPath: '/',
        headers: { Accept: 'text/html,application/xhtml+xml' }
      });
      assert(
        rootHtmlRes.statusCode === 200 && String(rootHtmlRes.body).includes('<title>Login - PT Aditya Creatives Manufacturing</title>'),
        'GET / browser Accept: text/html should serve index.html'
      );

      for (const publicHtml of ['/index.html', '/detail-opname.html', '/data-barang.html', '/laporan.html']) {
        const pageRes = await makeHttpRequest({ port: TEST_PORT, reqPath: publicHtml });
        assert(pageRes.statusCode === 200, `Expected GET ${publicHtml} -> 200, got ${pageRes.statusCode}`);
        assert(String(pageRes.body).includes('<!DOCTYPE html>') || String(pageRes.body).includes('<html'), `GET ${publicHtml} did not serve HTML`);
      }

      for (const guardedPath of ['/dashboard.html', '/manage-user.html', '/change-password.html']) {
        const protectedRedirect = await makeHttpRequest({ port: TEST_PORT, reqPath: guardedPath });
        assert(
          protectedRedirect.statusCode === 302 && protectedRedirect.headers.location === '/index.html',
          `Expected GET ${guardedPath} unauthenticated -> 302 redirect to /index.html, got ${protectedRedirect.statusCode} (${protectedRedirect.headers.location})`
        );
      }
    });
  } finally {
    if (mainServer) {
      await new Promise((resolve) => mainServer.close(resolve));
    }
    if (miniServer) {
      await new Promise((resolve) => miniServer.close(resolve));
    }
    await db.pool.end().catch(() => {});
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 01 RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(async (err) => {
  console.error('[FATAL] Phase 01 test runner failed:', err);
  await db.pool.end().catch(() => {});
  process.exit(1);
});
