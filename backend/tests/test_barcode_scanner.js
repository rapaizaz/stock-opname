/**
 * =============================================================================
 * O-STOCK ACM — BARCODE SCANNER & MYSQL INTEGRATION TEST SUITE (PHASE 10)
 * Verifies MySQL UNIQUE non-NULL barcode constraint (Migration 004), leading
 * zero preservation, active vs inactive vs unregistered lookup responses,
 * duplicate rejection on create/update, RBAC/CSRF, SQL injection defense, and
 * UI/module integration contracts without modifying other pages.
 * =============================================================================
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const app = require('../server');
const { pool } = require('../config/database');
const { runMigrations } = require('../scripts/runMigrations');

const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const SUFFIX = Date.now().toString().slice(-6);
const TEMP_PASSWORD = 'TempScan@2026Strong!';
const OP_PASSWORD = 'OpScanUser#2026Strong!';

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdItemIds = [];
const createdUserIds = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

function createHttpClient() {
  let cookieHeader = '';

  function request(method, urlPath, { body = null, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const target = new URL(urlPath, baseUrl);
      const reqHeaders = { ...headers };
      if (cookieHeader) reqHeaders.Cookie = cookieHeader;

      let payload = null;
      if (body !== null && body !== undefined) {
        payload = typeof body === 'string' ? body : JSON.stringify(body);
        if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
        reqHeaders['Content-Length'] = Buffer.byteLength(payload);
      }

      const req = http.request(
        {
          hostname: target.hostname,
          port: target.port,
          path: target.pathname + target.search,
          method,
          headers: reqHeaders
        },
        (res) => {
          const setCookies = res.headers['set-cookie'];
          if (Array.isArray(setCookies)) {
            const pairs = {};
            if (cookieHeader) {
              cookieHeader.split('; ').forEach((p) => {
                const idx = p.indexOf('=');
                if (idx > 0) pairs[p.slice(0, idx)] = p.slice(idx + 1);
              });
            }
            setCookies.forEach((raw) => {
              const pair = raw.split(';')[0];
              const idx = pair.indexOf('=');
              if (idx > 0) {
                const k = pair.slice(0, idx);
                const v = pair.slice(idx + 1);
                if (!v) delete pairs[k];
                else pairs[k] = v;
              }
            });
            cookieHeader = Object.entries(pairs)
              .map(([k, v]) => `${k}=${v}`)
              .join('; ');
          }

          let text = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            text += chunk;
          });
          res.on('end', () => {
            let json = null;
            try {
              json = text ? JSON.parse(text) : null;
            } catch (_e) {
              json = null;
            }
            resolve({ status: res.statusCode, text, json });
          });
        }
      );

      req.on('error', reject);
      if (payload !== null) req.write(payload);
      req.end();
    });
  }

  return {
    get: (p, o) => request('GET', p, o),
    post: (p, b, o = {}) => request('POST', p, { ...o, body: b }),
    patch: (p, b, o = {}) => request('PATCH', p, { ...o, body: b }),
    del: (p, o) => request('DELETE', p, o),
    clearCookie: () => {
      cookieHeader = '';
    }
  };
}

async function cleanup() {
  if (createdItemIds.length > 0) {
    const ph = createdItemIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM inventory_movements WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(`DELETE FROM inventory_balances WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'items' AND entity_id IN (${ph})`,
      createdItemIds
    );
    await pool.query(`DELETE FROM items WHERE id IN (${ph})`, createdItemIds);
  }
  if (createdUserIds.length > 0) {
    const ph = createdUserIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE actor_id IN (${ph}) OR (entity_type = 'users' AND entity_id IN (${ph}))`,
      [...createdUserIds, ...createdUserIds]
    );
    await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('O-STOCK ACM - BARCODE SCANNER & MYSQL VERIFICATION SUITE');
  console.log('=============================================================================\n');

  const [[baselineUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');

  await runMigrations();

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`[Test Server] Listening on ${baseUrl}\n`);

  const anonClient = createHttpClient();
  const adminClient = createHttpClient();
  const opClient = createHttpClient();
  let adminCsrf = null;
  let opCsrf = null;

  try {
    await test('Migration 004: items.barcode has UNIQUE index uq_items_barcode, nullable VARCHAR(100)', async () => {
      const [migs] = await pool.query(
        "SELECT migration_name FROM schema_migrations WHERE migration_name = '004_unique_item_barcode'"
      );
      assert.strictEqual(migs.length, 1);

      const [cols] = await pool.query(
        `SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'items' AND COLUMN_NAME = 'barcode'`
      );
      assert.strictEqual(cols.length, 1);
      assert.strictEqual(cols[0].DATA_TYPE, 'varchar');
      assert.strictEqual(Number(cols[0].CHARACTER_MAXIMUM_LENGTH), 100);
      assert.strictEqual(cols[0].IS_NULLABLE, 'YES');

      const [idxRows] = await pool.query("SHOW INDEX FROM items WHERE Key_name = 'uq_items_barcode'");
      assert.strictEqual(idxRows.length, 1);
      assert.strictEqual(Number(idxRows[0].Non_unique), 0);
    });

    await test('Authentication & RBAC setup (unauthenticated blocked 401; Admin + Operator sessions)', async () => {
      const unauth = await anonClient.get('/api/items/by-barcode/8991234567890');
      assert.strictEqual(unauth.status, 401);

      const adminLogin = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(adminLogin.status, 200);
      adminCsrf = adminLogin.json.csrfToken;

      const opUsername = `scan_op_${SUFFIX}`;
      const cr = await adminClient.post(
        '/api/users',
        {
          name: 'Operator Scanner Test',
          username: opUsername,
          email: `scanop.${SUFFIX}@adityacreatives.co.id`,
          role: 'operator',
          area_gudang: 'Gudang Utama',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(cr.status, 201, cr.text);
      createdUserIds.push(cr.json.user.id);

      const tempLogin = await opClient.post('/api/auth/login', {
        username: opUsername,
        password: TEMP_PASSWORD
      });
      await opClient.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: OP_PASSWORD,
          confirmPassword: OP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': tempLogin.json.csrfToken } }
      );
      opClient.clearCookie();
      const opLogin = await opClient.post('/api/auth/login', {
        username: opUsername,
        password: OP_PASSWORD
      });
      assert.strictEqual(opLogin.status, 200);
      opCsrf = opLogin.json.csrfToken;
    });

    const leadingZeroBarcode = `00899${SUFFIX}`;
    let primaryItem = null;
    let secondItem = null;

    await test('Leading zeros preserved as string; numeric type rejected; multi-area item linked via single barcode', async () => {
      const [cats, units, whs] = await Promise.all([
        adminClient.get('/api/categories'),
        adminClient.get('/api/units'),
        adminClient.get('/api/warehouses?includeAreas=true')
      ]);
      const cat = cats.json.categories[0];
      const unit = units.json.units[0];
      const areas = whs.json.warehouses.flatMap((w) => w.areas || []).filter((a) => a.is_active);
      assert(cat && unit && areas.length >= 2);

      // Numeric JSON barcode (not string) must be rejected cleanly
      const numTypeRes = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-NUM-${SUFFIX}`,
          barcode: 899123456,
          name: 'Invalid Numeric Barcode',
          category_id: cat.id,
          unit_id: unit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(numTypeRes.status, 400);

      const createRes = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-LZ-${SUFFIX}`,
          barcode: `  ${leadingZeroBarcode}  `,
          name: 'Label Karton Leading Zero',
          category_id: cat.id,
          unit_id: unit.id,
          min_stock: 5,
          opening_balances: [
            { warehouse_area_id: areas[0].id, quantity: 12 },
            { warehouse_area_id: areas[1].id, quantity: 8 }
          ]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(createRes.status, 201, createRes.text);
      primaryItem = createRes.json.item;
      createdItemIds.push(primaryItem.id);
      assert.strictEqual(primaryItem.barcode, leadingZeroBarcode);
      assert.strictEqual(primaryItem.locations_count, 2);
      assert.strictEqual(primaryItem.total_stock, 20);

      // Lookup exact leading zero returns 200 with multi-area breakdown
      const foundRes = await adminClient.get(`/api/items/by-barcode/${encodeURIComponent(leadingZeroBarcode)}`);
      assert.strictEqual(foundRes.status, 200, foundRes.text);
      assert.strictEqual(foundRes.json.status, 'found');
      assert.strictEqual(foundRes.json.item.id, primaryItem.id);
      assert.strictEqual(foundRes.json.item.barcode, leadingZeroBarcode);
      assert.strictEqual(foundRes.json.item.locations.length, 2);

      // Lookup WITHOUT leading zeros must NOT match (404 BARCODE_NOT_FOUND)
      const stripped = leadingZeroBarcode.replace(/^0+/, '');
      const missRes = await adminClient.get(`/api/items/by-barcode/${encodeURIComponent(stripped)}`);
      assert.strictEqual(missRes.status, 404);
      assert.strictEqual(missRes.json.code, 'BARCODE_NOT_FOUND');
      assert.strictEqual(missRes.json.status, 'not_found');

      // Operator CAN look up active barcode, CANNOT create item (403)
      const opLookup = await opClient.get(`/api/items/by-barcode/${encodeURIComponent(leadingZeroBarcode)}`);
      assert.strictEqual(opLookup.status, 200);
      assert.strictEqual(opLookup.json.item.item_code, primaryItem.item_code);

      const opCreate = await opClient.post(
        '/api/items',
        {
          item_code: `OP-TRY-${SUFFIX}`,
          barcode: `0077${SUFFIX}`,
          name: 'Unauthorized Create',
          category_id: cat.id,
          unit_id: unit.id
        },
        { headers: { 'X-CSRF-Token': opCsrf } }
      );
      assert.strictEqual(opCreate.status, 403);
    });

    await test('Duplicate barcode rejected on POST, PATCH, and direct MySQL insert; NULL/empty normalized cleanly', async () => {
      const [cats, units] = await Promise.all([
        adminClient.get('/api/categories'),
        adminClient.get('/api/units')
      ]);
      const cat = cats.json.categories[0];
      const unit = units.json.units[0];

      // Duplicate on create -> 409 DUPLICATE_BARCODE
      const dupCreate = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-DUP-${SUFFIX}`,
          barcode: leadingZeroBarcode,
          name: 'Barang Duplikat Barcode',
          category_id: cat.id,
          unit_id: unit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupCreate.status, 409);
      assert.strictEqual(dupCreate.json.code, 'DUPLICATE_BARCODE');

      // Create two items with NULL / empty-string barcode -> both normalized NULL and succeed
      const n1 = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-N1-${SUFFIX}`,
          barcode: null,
          name: 'Barang Tanpa Barcode 1',
          category_id: cat.id,
          unit_id: unit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(n1.status, 201);
      secondItem = n1.json.item;
      createdItemIds.push(secondItem.id);
      assert.strictEqual(secondItem.barcode, null);

      const n2 = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-N2-${SUFFIX}`,
          barcode: '   ',
          name: 'Barang Tanpa Barcode 2',
          category_id: cat.id,
          unit_id: unit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(n2.status, 201);
      createdItemIds.push(n2.json.item.id);
      assert.strictEqual(n2.json.item.barcode, null);

      // Duplicate on PATCH update -> 409 DUPLICATE_BARCODE
      const dupPatch = await adminClient.patch(
        `/api/items/${secondItem.id}`,
        { barcode: leadingZeroBarcode },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupPatch.status, 409);
      assert.strictEqual(dupPatch.json.code, 'DUPLICATE_BARCODE');

      // Updating an item keeping ITS OWN barcode succeeds
      const selfPatch = await adminClient.patch(
        `/api/items/${primaryItem.id}`,
        { barcode: leadingZeroBarcode, name: 'Label Karton Updated' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(selfPatch.status, 200);
      assert.strictEqual(selfPatch.json.item.name, 'Label Karton Updated');

      // Direct DB unique constraint check
      let dbDupErr = false;
      try {
        await pool.query(
          'INSERT INTO items (item_code, barcode, name, category_id, unit_id) VALUES (?, ?, ?, ?, ?)',
          [`DB-DUP-${SUFFIX}`, leadingZeroBarcode, 'DB Constraint Check', cat.id, unit.id]
        );
      } catch (err) {
        dbDupErr = err.code === 'ER_DUP_ENTRY';
      }
      assert(dbDupErr, 'Expected MySQL UNIQUE index uq_items_barcode to reject direct duplicate insert');
    });

    await test('Inactive/archived item distinguished clearly (409 ITEM_INACTIVE); restore returns 200 active', async () => {
      const [cats, units] = await Promise.all([
        adminClient.get('/api/categories'),
        adminClient.get('/api/units')
      ]);
      const archBarcode = `0099${SUFFIX}`;
      const cr = await adminClient.post(
        '/api/items',
        {
          item_code: `BAR-ARC-${SUFFIX}`,
          barcode: archBarcode,
          name: 'Komponen Nonaktif Test',
          category_id: cats.json.categories[0].id,
          unit_id: units.json.units[0].id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(cr.status, 201);
      const archItem = cr.json.item;
      createdItemIds.push(archItem.id);

      const archRes = await adminClient.del(`/api/items/${archItem.id}`, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(archRes.status, 200);

      const adminScanInactive = await adminClient.get(`/api/items/by-barcode/${encodeURIComponent(archBarcode)}`);
      assert.strictEqual(adminScanInactive.status, 409);
      assert.strictEqual(adminScanInactive.json.code, 'ITEM_INACTIVE');
      assert.strictEqual(adminScanInactive.json.status, 'inactive');
      assert.strictEqual(adminScanInactive.json.item.is_active, false);

      const opScanInactive = await opClient.get(`/api/items/by-barcode/${encodeURIComponent(archBarcode)}`);
      assert.strictEqual(opScanInactive.status, 409);
      assert.strictEqual(opScanInactive.json.code, 'ITEM_INACTIVE');
      assert.strictEqual(opScanInactive.json.status, 'inactive');
      assert.strictEqual(opScanInactive.json.item.created_by, undefined);

      const restRes = await adminClient.patch(`/api/items/${archItem.id}/restore`, {}, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(restRes.status, 200);

      const activeAgain = await opClient.get(`/api/items/by-barcode/${encodeURIComponent(archBarcode)}`);
      assert.strictEqual(activeAgain.status, 200);
      assert.strictEqual(activeAgain.json.status, 'found');
    });

    await test('SQL injection payloads & malformed barcodes safely handled without errors', async () => {
      const sqliRes = await adminClient.get(`/api/items/by-barcode/${encodeURIComponent("' OR '1'='1")}`);
      assert.strictEqual(sqliRes.status, 404);
      assert.strictEqual(sqliRes.json.code, 'BARCODE_NOT_FOUND');

      const emptyQuery = await adminClient.get('/api/items/by-barcode?barcode=');
      assert.strictEqual(emptyQuery.status, 400);
      assert.strictEqual(emptyQuery.json.code, 'INVALID_BARCODE');

      const tooLong = await adminClient.get(`/api/items/by-barcode/${'9'.repeat(101)}`);
      assert.strictEqual(tooLong.status, 400);
      assert.strictEqual(tooLong.json.code, 'INVALID_BARCODE');

      // Slash inside QR/barcode safely supported via query endpoint too
      const slashQuery = await adminClient.get('/api/items/by-barcode?barcode=ACM%2FQR%2F001');
      assert.strictEqual(slashQuery.status, 404);
      assert.strictEqual(slashQuery.json.code, 'BARCODE_NOT_FOUND');
    });

    await test('Frontend structure, reusable module, and zero-regression isolation contracts', async () => {
      const rootDir = path.join(__dirname, '..', '..');
      const dataBarangHtml = fs.readFileSync(path.join(rootDir, 'data-barang.html'), 'utf8');
      const dataBarangCss = fs.readFileSync(path.join(rootDir, 'data-barang.css'), 'utf8');
      const dataBarangJs = fs.readFileSync(path.join(rootDir, 'data-barang.js'), 'utf8');
      const scannerJs = fs.readFileSync(path.join(rootDir, 'barcode-scanner.js'), 'utf8');
      const dashboardCss = fs.readFileSync(path.join(rootDir, 'dashboard.css'), 'utf8');
      const detailOpnameHtml = fs.readFileSync(path.join(rootDir, 'detail-opname.html'), 'utf8');

      // Toolbar button placement: after filterStatusBarang & before btnImportExcel
      const idxStatus = dataBarangHtml.indexOf('id="filterStatusBarang"');
      const idxScan = dataBarangHtml.indexOf('id="btnScanBarcode"');
      const idxImport = dataBarangHtml.indexOf('id="btnImportExcel"');
      const idxTambah = dataBarangHtml.indexOf('id="btnTambahBarang"');
      assert(idxStatus > 0 && idxScan > idxStatus && idxImport > idxScan && idxTambah > idxImport);

      // Inline button beside Barcode (Opsional) & scripts ordering
      assert(dataBarangHtml.includes('id="btnScanItemBarcode"'));
      assert(dataBarangHtml.includes('id="barcodeLookupBackdrop"'));
      assert(dataBarangHtml.includes('id="itemFormScannerPopover"'));
      assert(dataBarangHtml.indexOf('src="vendor/html5-qrcode.min.js"') < dataBarangHtml.indexOf('src="barcode-scanner.js"'));
      assert(dataBarangHtml.indexOf('src="barcode-scanner.js"') < dataBarangHtml.indexOf('src="data-barang.js"'));

      // Camera formats (Code 128, Code 39, EAN-13, EAN-8, UPC-A, QR Code = 0 numeric filter)
      assert(scannerJs.includes('CODE_128') && scannerJs.includes('CODE_39') && scannerJs.includes('EAN_13'));
      assert(scannerJs.includes('EAN_8') && scannerJs.includes('UPC_A') && scannerJs.includes('QR_CODE'));
      assert(!scannerJs.includes('filter(Boolean)'));

      // CSS white scan button + zero pollution to global CSS or Stock Opname
      assert(dataBarangCss.includes('.btn-scan-barcode') && dataBarangCss.includes('#FFFFFF'));
      assert(!dashboardCss.includes('btn-scan-barcode'));
      assert(!detailOpnameHtml.includes('barcode-scanner.js'));
      assert(dataBarangJs.includes('ENDPOINTS.items.byBarcode'));
    });
  } finally {
    await cleanup();
    const [[afterUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
    console.log(`\n[Cleanup] Users preserved check: ${afterUsers.cnt}/${baselineUsers.cnt}`);
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end().catch(() => {});
  }

  console.log(`\nSummary: ${passed} Passed, ${failed} Failed.\n`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(async (err) => {
  console.error('[FATAL]', err);
  await cleanup().catch(() => {});
  if (server) server.close();
  await pool.end().catch(() => {});
  process.exit(1);
});

