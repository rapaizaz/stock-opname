/**
 * =============================================================================
 * PHASE 02.6 VERIFICATION SUITE - EXCEL IMPORT FOUNDATION
 * Verifies .xlsx template generation, invalid file/header guards, dry-run
 * preview, atomic commit rollback on validation error, skip vs update modes,
 * inventory_balances + import_balance movement creation, RBAC & CSRF.
 * =============================================================================
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const assert = require('assert');
const http = require('http');
const ExcelJS = require('exceljs');

const app = require('../server');
const { pool } = require('../config/database');

const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const SUFFIX = Date.now().toString().slice(-6);
const TEMP_PASSWORD = 'TempXls@2026Strong!';
const OP_PASSWORD = 'OpXlsUser#2026Strong!';

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdUserIds = [];
const createdItemCodes = [];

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

  function request(method, urlPath, { body = null, headers = {}, binaryResponse = false } = {}) {
    return new Promise((resolve, reject) => {
      const target = new URL(urlPath, baseUrl);
      const reqHeaders = { ...headers };
      if (cookieHeader) reqHeaders.Cookie = cookieHeader;

      let payload = null;
      if (body !== null && body !== undefined) {
        if (Buffer.isBuffer(body)) {
          payload = body;
          if (!reqHeaders['Content-Type']) {
            reqHeaders['Content-Type'] =
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
          }
        } else if (typeof body === 'string') {
          payload = body;
          if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
        } else {
          payload = JSON.stringify(body);
          if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
        }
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
            const cookiePairs = {};
            if (cookieHeader) {
              cookieHeader.split('; ').forEach((p) => {
                const eqIdx = p.indexOf('=');
                if (eqIdx > 0) cookiePairs[p.slice(0, eqIdx)] = p.slice(eqIdx + 1);
              });
            }
            setCookies.forEach((raw) => {
              const pair = raw.split(';')[0];
              const eqIdx = pair.indexOf('=');
              if (eqIdx > 0) {
                const k = pair.slice(0, eqIdx);
                const v = pair.slice(eqIdx + 1);
                if (!v) delete cookiePairs[k];
                else cookiePairs[k] = v;
              }
            });
            cookieHeader = Object.entries(cookiePairs)
              .map(([k, v]) => `${k}=${v}`)
              .join('; ');
          }

          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const rawBuffer = Buffer.concat(chunks);
            if (binaryResponse) {
              resolve({ status: res.statusCode, headers: res.headers, buffer: rawBuffer });
              return;
            }
            const text = rawBuffer.toString('utf8');
            let json = null;
            try {
              json = text ? JSON.parse(text) : null;
            } catch (_e) {
              json = null;
            }
            resolve({ status: res.statusCode, headers: res.headers, text, json, buffer: rawBuffer });
          });
        }
      );

      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  return {
    get: (p, opts) => request('GET', p, opts),
    post: (p, body, opts = {}) => request('POST', p, { ...opts, body }),
    clearCookie: () => {
      cookieHeader = '';
    }
  };
}

async function buildWorkbookBuffer(rows, customHeaders = null) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Import');
  const headers = customHeaders || [
    'kode_barang',
    'nama_barang',
    'kategori',
    'satuan',
    'barcode',
    'min_stock',
    'deskripsi',
    'kode_area',
    'stok_awal'
  ];
  ws.addRow(headers);
  for (const r of rows) {
    ws.addRow(r);
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

async function cleanup() {
  if (createdItemCodes.length > 0) {
    const ph = createdItemCodes.map(() => '?').join(', ');
    const [itemRows] = await pool.query(`SELECT id FROM items WHERE item_code IN (${ph})`, createdItemCodes);
    const ids = itemRows.map((r) => r.id);
    if (ids.length > 0) {
      const iph = ids.map(() => '?').join(', ');
      await pool.query(`DELETE FROM inventory_movements WHERE item_id IN (${iph})`, ids);
      await pool.query(`DELETE FROM inventory_balances WHERE item_id IN (${iph})`, ids);
      await pool.query(`DELETE FROM items WHERE id IN (${iph})`, ids);
    }
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'items' AND action = 'ITEMS_EXCEL_IMPORTED' AND details LIKE ?`,
      [`%${SUFFIX}%`]
    );
  }
  if (createdUserIds.length > 0) {
    const ph = createdUserIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM audit_logs WHERE target_user_id IN (${ph}) OR actor_id IN (${ph})`, [
      ...createdUserIds,
      ...createdUserIds
    ]);
    await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('O-STOCK ACM - PHASE 02.6 EXCEL IMPORT VERIFICATION SUITE');
  console.log('=============================================================================\n');

  const [[baselineUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`[Test Server] Listening on ${baseUrl}\n`);

  const anonClient = createHttpClient();
  const adminClient = createHttpClient();
  let adminCsrf = null;
  let activeAreaCode = null;

  try {
    await test('Admin login & live warehouse area lookup', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      adminCsrf = loginRes.json.csrfToken;

      const whRes = await adminClient.get('/api/warehouses?includeAreas=true');
      assert.strictEqual(whRes.status, 200);
      const area = whRes.json.warehouses.flatMap((w) => w.areas || []).find((a) => a.is_active);
      assert(area, 'Expected active seeded warehouse area');
      activeAreaCode = area.code;
    });

    await test('Unauthenticated, CSRF missing & Operator RBAC blocked from Excel Import endpoints', async () => {
      assert.strictEqual((await anonClient.get('/api/items/import/template')).status, 401);

      const noCsrf = await adminClient.post('/api/items/import/preview', Buffer.from('test'));
      assert.strictEqual(noCsrf.status, 403);

      const opUsername = `p2xls_${SUFFIX}`;
      const cr = await adminClient.post(
        '/api/users',
        {
          name: 'Excel Operator Test',
          username: opUsername,
          email: `p2xls.${SUFFIX}@adityacreatives.co.id`,
          role: 'operator',
          area_gudang: 'Gudang Utama',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(cr.status, 201);
      createdUserIds.push(cr.json.user.id);

      const opClient = createHttpClient();
      const opLogin = await opClient.post('/api/auth/login', {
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
        { headers: { 'X-CSRF-Token': opLogin.json.csrfToken } }
      );
      opClient.clearCookie();
      const opReLogin = await opClient.post('/api/auth/login', {
        username: opUsername,
        password: OP_PASSWORD
      });

      assert.strictEqual((await opClient.get('/api/items/import/template')).status, 403);
      assert.strictEqual(
        (
          await opClient.post('/api/items/import/preview', Buffer.from('PK\x03\x04'), {
            headers: { 'X-CSRF-Token': opReLogin.json.csrfToken }
          })
        ).status,
        403
      );
    });

    await test('GET /api/items/import/template returns valid multi-sheet .xlsx workbook', async () => {
      const res = await adminClient.get('/api/items/import/template', { binaryResponse: true });
      assert.strictEqual(res.status, 200);
      assert(String(res.headers['content-type']).includes('spreadsheetml'));
      assert(res.buffer[0] === 0x50 && res.buffer[1] === 0x4b, 'Expected ZIP/XLSX signature PK');

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.buffer);
      assert.strictEqual(wb.worksheets.length, 2);
      assert.strictEqual(wb.worksheets[0].name, 'Template Data Barang');
      assert.strictEqual(wb.worksheets[1].name, 'Referensi Master Sistem');
    });

    await test('Invalid file signature & invalid template headers rejected with 400', async () => {
      const badFile = await adminClient.post(
        '/api/items/import/preview',
        Buffer.from('not-an-excel-file-at-all'),
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(badFile.status, 400);
      assert.strictEqual(badFile.json.code, 'INVALID_EXCEL_FILE');

      const wrongHeaderBuf = await buildWorkbookBuffer([['A', 'B']], ['col_x', 'col_y']);
      const badHeader = await adminClient.post('/api/items/import/preview', wrongHeaderBuf, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(badHeader.status, 400);
      assert.strictEqual(badHeader.json.code, 'INVALID_TEMPLATE_HEADERS');
    });

    const code1 = `XLS-${SUFFIX}-01`;
    const code2 = `XLS-${SUFFIX}-02`;
    createdItemCodes.push(code1, code2);

    await test('Dry-run preview catches errors (bad category/area, decimal on integer, in-file duplicate) without mutating DB, commit rejects atomically', async () => {
      const badWorkbook = await buildWorkbookBuffer([
        [code1, 'Valid Item Would Rollback', 'Elektronik', 'Unit', '899001', 2, 'ok', activeAreaCode, 5],
        [`ERR-${SUFFIX}-1`, 'Bad Category', 'KategoriFiktif', 'Unit', '', 0, '', '', ''],
        [`ERR-${SUFFIX}-2`, 'Frac on PCS', 'Elektronik', 'PCS', '', 0, '', activeAreaCode, 2.5],
        [code1, 'Duplicate In Same File', 'Elektronik', 'Unit', '', 0, '', '', '']
      ]);

      const prevRes = await adminClient.post('/api/items/import/preview?mode=skip', badWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(prevRes.status, 200, prevRes.text);
      assert.strictEqual(prevRes.json.summary.totalRows, 4);
      assert.strictEqual(prevRes.json.summary.validCount, 1);
      assert.strictEqual(prevRes.json.summary.errorCount, 3);

      // Commit without allowPartial MUST abort and insert ZERO rows!
      const blockedCommit = await adminClient.post('/api/items/import/commit?mode=skip', badWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(blockedCommit.status, 400);
      assert.strictEqual(blockedCommit.json.code, 'IMPORT_VALIDATION_FAILED');

      const [dbCheck] = await pool.query('SELECT id FROM items WHERE item_code = ?', [code1]);
      assert.strictEqual(dbCheck.length, 0, 'Rolled-back commit must not persist code1');
    });

    await test('Valid .xlsx commit creates items + decimal KG balance + import_balance movement + supports skip & update modes', async () => {
      const goodWorkbook = await buildWorkbookBuffer([
        [code1, 'Imported Steel Bolt', 'Sparepart', 'Unit', `899X${SUFFIX}`, 5, 'Batch 1', activeAreaCode, 25],
        [code2, 'Imported Copper Coil', 'Bahan Baku', 'KG', `899Y${SUFFIX}`, 1.25, 'Batch 1', activeAreaCode, 14.375]
      ]);

      const commitRes = await adminClient.post('/api/items/import/commit?mode=skip', goodWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(commitRes.status, 200, commitRes.text);
      assert.strictEqual(commitRes.json.summary.inserted, 2);

      const listKg = await adminClient.get(`/api/items?search=${encodeURIComponent(code2)}`);
      assert.strictEqual(listKg.status, 200);
      assert.strictEqual(listKg.json.items.length, 1);
      assert.strictEqual(listKg.json.items[0].total_stock, 14.375);

      const [movRows] = await pool.query(
        "SELECT movement_type, qty_before, qty_change, qty_after FROM inventory_movements WHERE item_id = ? AND movement_type = 'import_balance'",
        [listKg.json.items[0].id]
      );
      assert.strictEqual(movRows.length, 1);
      assert.strictEqual(Number(movRows[0].qty_after), 14.375);

      // Re-import in skip mode -> skipped = 2, inserted = 0
      const skipRes = await adminClient.post('/api/items/import/commit?mode=skip', goodWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(skipRes.status, 200);
      assert.strictEqual(skipRes.json.summary.skipped, 2);
      assert.strictEqual(skipRes.json.summary.inserted, 0);

      // Re-import in update mode -> updates name & keeps integrity, blocks fractional conflict
      const updateWorkbook = await buildWorkbookBuffer([
        [code1, 'Imported Steel Bolt V2', 'Sparepart', 'Unit', `899X${SUFFIX}`, 10, 'Updated', '', '']
      ]);
      const updRes = await adminClient.post('/api/items/import/commit?mode=update', updateWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(updRes.status, 200, updRes.text);
      assert.strictEqual(updRes.json.summary.updated, 1);

      const checkV2 = await adminClient.get(`/api/items?search=${encodeURIComponent(code1)}`);
      assert.strictEqual(checkV2.json.items[0].name, 'Imported Steel Bolt V2');
      assert.strictEqual(checkV2.json.items[0].min_stock, 10);

      // Trying to switch KG item (holding 14.375 stock) to Unit in update mode must trigger 409 FRACTIONAL_STOCK_CONFLICT
      const badSwitchWorkbook = await buildWorkbookBuffer([
        [code2, 'Copper Switch Unit', 'Bahan Baku', 'Unit', '', 1, '', '', '']
      ]);
      const conflictRes = await adminClient.post('/api/items/import/commit?mode=update', badSwitchWorkbook, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(conflictRes.status, 409);
      assert.strictEqual(conflictRes.json.code, 'FRACTIONAL_STOCK_CONFLICT');
    });
  } finally {
    await cleanup();
    const [[afterUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
    console.log(`\n[Cleanup] Users preserved check: ${afterUsers.cnt}/${baselineUsers.cnt}`);

    await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
    await pool.end();
  }

  console.log(`\nSummary: ${passed} Passed, ${failed} Failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(async (err) => {
  console.error('[FATAL]', err);
  try {
    await cleanup();
    await pool.end();
  } catch (_e) {}
  process.exit(1);
});

