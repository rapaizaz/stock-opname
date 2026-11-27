/**
 * =============================================================================
 * O-STOCK ACM — PHASE 03 WAREHOUSE & AREA MANAGEMENT VERIFICATION SUITE
 * Verifies MySQL warehouse/area CRUD, duplicate/stock guards, truthful DB
 * summary (no fake opname counts), mixed-unit no-sum rule, multi-area item
 * view, Operator scoped RBAC, Pimpinan read-only RBAC, CSRF, HTML guards,
 * audit logging, and sidebar wiring without regressions.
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
const TEMP_PASSWORD = 'TempWhUser@2026!';
const USER_PASSWORD = 'PermWhUser#2026Strong!';
const SUFFIX = Date.now().toString().slice(-6);

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdWarehouseIds = [];
const createdAreaIds = [];
const createdItemIds = [];
const createdUserIds = [];
const createdOpnameSessionIds = [];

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
              json = JSON.parse(text);
            } catch (_e) {
              json = null;
            }
            resolve({ status: res.statusCode, headers: res.headers, text, json });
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
    post: (p, body, csrf) =>
      request('POST', p, {
        body,
        headers: csrf ? { 'X-CSRF-Token': csrf } : {}
      }),
    patch: (p, body, csrf) =>
      request('PATCH', p, {
        body,
        headers: csrf ? { 'X-CSRF-Token': csrf } : {}
      })
  };
}

async function createAndActivateUser(adminClient, adminCsrf, { name, username, email, role, area_gudang }) {
  const createRes = await adminClient.post(
    '/api/users',
    {
      name,
      username,
      email,
      role,
      area_gudang: area_gudang || null,
      temporaryPassword: TEMP_PASSWORD,
      confirmPassword: TEMP_PASSWORD,
      is_active: true
    },
    adminCsrf
  );
  assert.strictEqual(createRes.status, 201, `Create user ${username} failed: ${createRes.text}`);
  createdUserIds.push(createRes.json.user.id);

  const client = createHttpClient();
  const login1 = await client.post('/api/auth/login', { username, password: TEMP_PASSWORD });
  assert.strictEqual(login1.status, 200);
  const changePw = await client.post(
    '/api/auth/change-temporary-password',
    { currentPassword: TEMP_PASSWORD, newPassword: USER_PASSWORD, confirmPassword: USER_PASSWORD },
    login1.json.csrfToken
  );
  assert.strictEqual(changePw.status, 200);
  const login2 = await client.post('/api/auth/login', { username, password: USER_PASSWORD });
  assert.strictEqual(login2.status, 200);

  return {
    id: createRes.json.user.id,
    client,
    csrf: login2.json.csrfToken
  };
}

async function cleanup() {
  if (createdOpnameSessionIds.length > 0) {
    const ph = createdOpnameSessionIds.map(() => '?').join(',');
    await pool.query(`DELETE FROM stock_opname_items WHERE session_id IN (${ph})`, createdOpnameSessionIds);
    await pool.query(`DELETE FROM stock_opname_sessions WHERE id IN (${ph})`, createdOpnameSessionIds);
  }
  if (createdItemIds.length > 0) {
    const ph = createdItemIds.map(() => '?').join(',');
    await pool.query(`DELETE FROM inventory_movements WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(`DELETE FROM inventory_balances WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'items' AND entity_id IN (${ph})`,
      createdItemIds
    );
    await pool.query(`DELETE FROM items WHERE id IN (${ph})`, createdItemIds);
  }
  if (createdAreaIds.length > 0) {
    const ph = createdAreaIds.map(() => '?').join(',');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouse_areas' AND entity_id IN (${ph})`,
      createdAreaIds
    );
    await pool.query(`DELETE FROM warehouse_areas WHERE id IN (${ph})`, createdAreaIds);
  }
  if (createdWarehouseIds.length > 0) {
    const ph = createdWarehouseIds.map(() => '?').join(',');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouses' AND entity_id IN (${ph})`,
      createdWarehouseIds
    );
    await pool.query(`DELETE FROM warehouses WHERE id IN (${ph})`, createdWarehouseIds);
  }
  if (createdUserIds.length > 0) {
    const ph = createdUserIds.map(() => '?').join(',');
    await pool.query(`DELETE FROM audit_logs WHERE target_user_id IN (${ph})`, createdUserIds);
    await pool.query(`DELETE FROM audit_logs WHERE actor_id IN (${ph})`, createdUserIds);
    await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('=============================================================================');
  console.log('O-STOCK ACM — PHASE 03 WAREHOUSE & AREA MANAGEMENT TEST SUITE');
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
  let adminCsrf = null;

  let whA = null;
  let whB = null;
  let areaA1 = null;
  let areaA2 = null;
  let areaB1 = null;
  let areaOtherWh = null;
  let pcsUnit = null;
  let kgUnit = null;
  let category = null;

  try {
    await test('Unauthenticated access blocked (302 /gudang.html, 401 warehouse/area APIs)', async () => {
      const htmlRes = await anonClient.get('/gudang.html');
      assert.strictEqual(htmlRes.status, 302);
      assert.strictEqual(htmlRes.headers.location, '/index.html');

      for (const p of [
        '/api/warehouses/summary',
        '/api/warehouses',
        '/api/warehouses/1',
        '/api/warehouses/1/areas',
        '/api/warehouses/1/items',
        '/api/areas/1/items'
      ]) {
        const res = await anonClient.get(p);
        assert.strictEqual(res.status, 401, `Expected 401 on ${p}, got ${res.status}`);
      }
    });

    await test('Admin login & initial DB summary verification (truthful opname unavailable state)', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      adminCsrf = loginRes.json.csrfToken;
      assert(adminCsrf);

      const whRes = await adminClient.get('/api/warehouses/summary');
      assert.strictEqual(whRes.status, 200);
      const summary = whRes.json.summary;
      assert(summary.total_warehouses >= 3);
      assert(summary.total_areas >= 3);
      assert.strictEqual(typeof summary.unique_items_count, 'number');

      // Check real opname count in DB matches summary
      const [[opRows]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM stock_opname_items soi
         INNER JOIN stock_opname_sessions sos ON sos.id = soi.session_id
         WHERE soi.warehouse_area_id IS NOT NULL AND sos.status <> 'dibatalkan'`
      );
      if (Number(opRows.cnt) === 0) {
        assert.strictEqual(summary.checked_areas.available, false);
        assert.strictEqual(summary.checked_areas.checked_count, null);
        assert.strictEqual(summary.checked_areas.display, 'Belum tersedia');
      } else {
        assert.strictEqual(summary.checked_areas.available, true);
      }

      const [catsRes, unitsRes] = await Promise.all([
        adminClient.get('/api/categories'),
        adminClient.get('/api/units')
      ]);
      category = catsRes.json.categories[0];
      unitsRes.json.units.forEach((u) => {
        if (!u.allow_decimal && !pcsUnit) pcsUnit = u;
        if (u.allow_decimal && !kgUnit) kgUnit = u;
      });
      assert(category && pcsUnit && kgUnit, 'Expected category, integer unit, and decimal unit');
    });

    await test('Warehouse CRUD: validation, duplicate code/name rejection (409), audit log, search/filter/pagination', async () => {
      const noCsrf = await adminClient.post('/api/warehouses', {
        code: `GDG-NCSRF-${SUFFIX}`,
        name: `Gudang NoCSRF ${SUFFIX}`
      });
      assert.strictEqual(noCsrf.status, 403);

      const invalid = await adminClient.post(
        '/api/warehouses',
        { code: '', name: '' },
        adminCsrf
      );
      assert.strictEqual(invalid.status, 400);

      const createA = await adminClient.post(
        '/api/warehouses',
        {
          code: `GDG-TST-A-${SUFFIX}`,
          name: `Gudang Test A ${SUFFIX}`,
          description: 'Gudang uji phase 03',
          is_active: true
        },
        adminCsrf
      );
      assert.strictEqual(createA.status, 201, `Create WH A failed: ${createA.text}`);
      whA = createA.json.warehouse;
      createdWarehouseIds.push(whA.id);

      const createB = await adminClient.post(
        '/api/warehouses',
        {
          code: `GDG-TST-B-${SUFFIX}`,
          name: `Gudang Test B ${SUFFIX}`,
          description: 'Gudang pembanding RBAC',
          is_active: true
        },
        adminCsrf
      );
      assert.strictEqual(createB.status, 201);
      whB = createB.json.warehouse;
      createdWarehouseIds.push(whB.id);

      // Duplicate code & name
      const dupCode = await adminClient.post(
        '/api/warehouses',
        { code: `gdg-tst-a-${SUFFIX}`, name: `Nama Unik ${SUFFIX}`, is_active: true },
        adminCsrf
      );
      assert.strictEqual(dupCode.status, 409);
      assert.strictEqual(dupCode.json.code, 'DUPLICATE_WAREHOUSE');
      assert(Array.isArray(dupCode.json.errors) && dupCode.json.errors[0].field === 'code');

      const dupName = await adminClient.post(
        '/api/warehouses',
        { code: `GDG-UNIK-${SUFFIX}`, name: `gudang test a ${SUFFIX}`, is_active: true },
        adminCsrf
      );
      assert.strictEqual(dupName.status, 409);
      assert.strictEqual(dupName.json.code, 'DUPLICATE_WAREHOUSE');
      assert(Array.isArray(dupName.json.errors) && dupName.json.errors[0].field === 'name');

      // Audit log recorded
      const [audits] = await pool.query(
        "SELECT action FROM audit_logs WHERE entity_type = 'warehouses' AND entity_id = ?",
        [whA.id]
      );
      assert(audits.length >= 1);

      // Edit description
      const editRes = await adminClient.patch(
        `/api/warehouses/${whA.id}`,
        { description: 'Deskripsi gudang diperbarui' },
        adminCsrf
      );
      assert.strictEqual(editRes.status, 200);
      assert.strictEqual(editRes.json.warehouse.description, 'Deskripsi gudang diperbarui');

      // Search & Pagination
      const searchRes = await adminClient.get(
        `/api/warehouses?search=${encodeURIComponent(`GDG-TST-A-${SUFFIX}`)}&status=all&page=1&limit=1`
      );
      assert.strictEqual(searchRes.status, 200);
      assert.strictEqual(searchRes.json.warehouses.length, 1);
      assert.strictEqual(searchRes.json.warehouses[0].id, whA.id);
      assert.strictEqual(searchRes.json.pagination.totalItems, 1);
    });

    await test('Area CRUD: invalid warehouse 404, duplicate rejection 409, status=all, empty deactivation allowed', async () => {
      const badWh = await adminClient.post(
        '/api/warehouses/999999/areas',
        { code: 'X1', name: 'Rak X1' },
        adminCsrf
      );
      assert.strictEqual(badWh.status, 404);

      const cA1 = await adminClient.post(
        `/api/warehouses/${whA.id}/areas`,
        { code: `A1-${SUFFIX}`, name: `Rak A1 ${SUFFIX}`, description: 'Rak utama', is_active: true },
        adminCsrf
      );
      assert.strictEqual(cA1.status, 201);
      areaA1 = cA1.json.area;
      createdAreaIds.push(areaA1.id);

      const cA2 = await adminClient.post(
        `/api/warehouses/${whA.id}/areas`,
        { code: `A2-${SUFFIX}`, name: `Rak A2 ${SUFFIX}`, description: 'Rak sekunder', is_active: true },
        adminCsrf
      );
      assert.strictEqual(cA2.status, 201);
      areaA2 = cA2.json.area;
      createdAreaIds.push(areaA2.id);

      const cB1 = await adminClient.post(
        `/api/warehouses/${whA.id}/areas`,
        { code: `B1-${SUFFIX}`, name: `Rak B1 ${SUFFIX}`, is_active: true },
        adminCsrf
      );
      assert.strictEqual(cB1.status, 201);
      areaB1 = cB1.json.area;
      createdAreaIds.push(areaB1.id);

      const cOther = await adminClient.post(
        `/api/warehouses/${whB.id}/areas`,
        { code: `A1-${SUFFIX}`, name: `Rak A1 ${SUFFIX}`, is_active: true },
        adminCsrf
      );
      assert.strictEqual(cOther.status, 201, 'Same area code allowed in a different warehouse');
      areaOtherWh = cOther.json.area;
      createdAreaIds.push(areaOtherWh.id);

      // Duplicate in same warehouse rejected
      const dupAreaCode = await adminClient.post(
        `/api/warehouses/${whA.id}/areas`,
        { code: `a1-${SUFFIX}`, name: `Rak Lain ${SUFFIX}` },
        adminCsrf
      );
      assert.strictEqual(dupAreaCode.status, 409);

      // Empty area B1 can be deactivated and still visible with status=all
      const deactEmpty = await adminClient.patch(
        `/api/areas/${areaB1.id}`,
        { is_active: false },
        adminCsrf
      );
      assert.strictEqual(deactEmpty.status, 200);
      assert.strictEqual(deactEmpty.json.area.is_active, false);

      const activeOnlyRes = await adminClient.get(`/api/warehouses/${whA.id}/areas?status=active`);
      assert.strictEqual(activeOnlyRes.status, 200);
      assert.strictEqual(activeOnlyRes.json.areas.length, 2);

      const allAreasRes = await adminClient.get(`/api/warehouses/${whA.id}/areas?status=all`);
      assert.strictEqual(allAreasRes.status, 200);
      assert.strictEqual(allAreasRes.json.areas.length, 3);
    });

    await test('Mixed-Unit Stock Rule (never sum kg + unit/pcs), multi-area items, area items & active-stock deactivation guard', async () => {
      // Create Item 1 (KG, decimal) placed in BOTH areaA1 (100) and areaA2 (80)
      const kgItemRes = await adminClient.post(
        '/api/items',
        {
          item_code: `WH-KG-${SUFFIX}`,
          barcode: `8990001${SUFFIX}`,
          name: `Bahan Kimia Cair ${SUFFIX}`,
          category_id: category.id,
          unit_id: kgUnit.id,
          min_stock: 10,
          initial_stock: 100,
          warehouse_area_id: areaA1.id
        },
        adminCsrf
      );
      assert.strictEqual(kgItemRes.status, 201, `KG item failed: ${kgItemRes.text}`);
      const kgItem = kgItemRes.json.item;
      createdItemIds.push(kgItem.id);

      // Also allocate 80 KG to areaA2
      const adjA2 = await adminClient.post(
        `/api/items/${kgItem.id}/locations`,
        {
          warehouse_area_id: areaA2.id,
          quantity: 80,
          movement_type: 'manual_adjustment',
          notes: 'Tambah stok area A2'
        },
        adminCsrf
      );
      assert.strictEqual(adjA2.status, 200, `adjA2 failed: ${adjA2.text}`);

      // Create Item 2 (PCS/integer) in areaA1 (50) -> MIXED units inside areaA1!
      const pcsItemRes = await adminClient.post(
        '/api/items',
        {
          item_code: `WH-PCS-${SUFFIX}`,
          barcode: `8990002${SUFFIX}`,
          name: `Box Kemasan ${SUFFIX}`,
          category_id: category.id,
          unit_id: pcsUnit.id,
          min_stock: 5,
          initial_stock: 50,
          warehouse_area_id: areaA1.id
        },
        adminCsrf
      );
      assert.strictEqual(pcsItemRes.status, 201, `PCS item failed: ${pcsItemRes.text}`);
      const pcsItem = pcsItemRes.json.item;
      createdItemIds.push(pcsItem.id);

      // Verify warehouse detail endpoint counts
      const detailRes = await adminClient.get(`/api/warehouses/${whA.id}`);
      assert.strictEqual(detailRes.status, 200);
      assert.strictEqual(detailRes.json.warehouse.area_count, 2); // 2 active areas
      assert.strictEqual(detailRes.json.warehouse.total_area_count, 3); // including inactive B1
      assert.strictEqual(detailRes.json.warehouse.sku_count, 2); // 2 distinct active SKUs

      // Verify area list mixed-unit rule
      const areasRes = await adminClient.get(`/api/warehouses/${whA.id}/areas?status=all&limit=10`);
      assert.strictEqual(areasRes.status, 200);
      const resA1 = areasRes.json.areas.find((a) => a.id === areaA1.id);
      const resA2 = areasRes.json.areas.find((a) => a.id === areaA2.id);
      const resB1 = areasRes.json.areas.find((a) => a.id === areaB1.id);

      assert.strictEqual(resA1.has_mixed_units, true);
      assert.strictEqual(resA1.total_quantity, null, 'Mixed units MUST NEVER produce a combined numeric total');
      assert.strictEqual(resA1.stock_by_unit.length, 2);
      assert(!String(resA1.total_stock_display).includes('150'), 'Mixed units display MUST NOT say 150');

      assert.strictEqual(resA2.has_mixed_units, false);
      assert.strictEqual(resA2.total_quantity, 80);
      assert(String(resA2.total_stock_display).includes('80'));

      assert.strictEqual(resB1.total_quantity, 0);
      assert.strictEqual(resB1.total_stock_display, '0');

      // Verify Area Detail Items endpoint
      const areaItemsRes = await adminClient.get(`/api/areas/${areaA1.id}/items`);
      assert.strictEqual(areaItemsRes.status, 200);
      assert.strictEqual(areaItemsRes.json.items.length, 2);
      assert.strictEqual(areaItemsRes.json.stock_summary.has_mixed_units, true);
      assert.strictEqual(areaItemsRes.json.stock_summary.sku_count, 2);

      // Verify Warehouse Items Tab endpoint (multi-area shows A1 + A2 with total_qty 180 for KG item)
      const whItemsRes = await adminClient.get(`/api/warehouses/${whA.id}/items`);
      assert.strictEqual(whItemsRes.status, 200);
      assert.strictEqual(whItemsRes.json.items.length, 3); // kg@A1, kg@A2, pcs@A1
      const kgRows = whItemsRes.json.items.filter((it) => it.item_id === kgItem.id);
      assert.strictEqual(kgRows.length, 2);
      assert.strictEqual(kgRows[0].warehouse_total_qty, 180);
      assert.strictEqual(kgRows[0].warehouse_area_locations_count, 2);

      // Area filter on warehouse items works
      const filteredItemsRes = await adminClient.get(`/api/warehouses/${whA.id}/items?area_id=${areaA2.id}`);
      assert.strictEqual(filteredItemsRes.status, 200);
      assert.strictEqual(filteredItemsRes.json.items.length, 1);
      assert.strictEqual(filteredItemsRes.json.items[0].item_id, kgItem.id);

      // Block deactivating areaA1 & warehouseA while active stock exists
      const blockAreaDeact = await adminClient.patch(
        `/api/areas/${areaA1.id}`,
        { is_active: false },
        adminCsrf
      );
      assert.strictEqual(blockAreaDeact.status, 409);
      assert.strictEqual(blockAreaDeact.json.code, 'AREA_HAS_ACTIVE_STOCK');

      const blockWhDeact = await adminClient.patch(
        `/api/warehouses/${whA.id}`,
        { is_active: false },
        adminCsrf
      );
      assert.strictEqual(blockWhDeact.status, 409);
      assert.strictEqual(blockWhDeact.json.code, 'WAREHOUSE_HAS_ACTIVE_STOCK');
    });

    await test('Checked Areas summary reflects real stock_opname_items when present and reverts cleanly', async () => {
      const [[beforeExisting]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM stock_opname_items soi
         INNER JOIN stock_opname_sessions sos ON sos.id = soi.session_id
         WHERE soi.warehouse_area_id IS NOT NULL AND sos.status <> 'dibatalkan'`
      );

      if (Number(beforeExisting.cnt) === 0) {
        const [[adminUser]] = await pool.query('SELECT id FROM users WHERE username = ?', [ADMIN_USERNAME]);
        const [sessIns] = await pool.query(
          `INSERT INTO stock_opname_sessions (session_code, title, period_label, opname_date, warehouse_id, status, created_by)
           VALUES (?, ?, ?, CURDATE(), ?, 'berjalan', ?)`,
          [`SOP-WH-${SUFFIX}`, `Opname Uji ${SUFFIX}`, `Oktober ${SUFFIX}`, whA.id, adminUser.id]
        );
        const sessId = sessIns.insertId;
        createdOpnameSessionIds.push(sessId);

        const itemId = createdItemIds[0];
        await pool.query(
          `INSERT INTO stock_opname_items (session_id, item_id, warehouse_area_id, system_qty, physical_qty, status, checked_by, checked_at)
           VALUES (?, ?, ?, 100, 100, 'sesuai', ?, NOW())`,
          [sessId, itemId, areaA1.id, adminUser.id]
        );

        const sumRes = await adminClient.get('/api/warehouses/summary');
        assert.strictEqual(sumRes.status, 200);
        assert.strictEqual(sumRes.json.summary.checked_areas.available, true);
        assert.strictEqual(sumRes.json.summary.checked_areas.checked_count, 1);
        assert(sumRes.json.summary.checked_areas.display.startsWith('1 / '));

        // Clean up opname session right away
        await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sessId]);
        await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sessId]);
        createdOpnameSessionIds.pop();

        const revertedRes = await adminClient.get('/api/warehouses/summary');
        assert.strictEqual(revertedRes.status, 200);
        assert.strictEqual(revertedRes.json.summary.checked_areas.available, false);
        assert.strictEqual(revertedRes.json.summary.checked_areas.display, 'Belum tersedia');
      }
    });

    await test('RBAC: Operator scoped strictly to assigned area_gudang (403 others, 403 writes); Pimpinan read-only all', async () => {
      const opScoped = await createAndActivateUser(adminClient, adminCsrf, {
        name: `Operator WH A ${SUFFIX}`,
        username: `op_wha_${SUFFIX}`,
        email: `op_wha_${SUFFIX}@test.acm.local`,
        role: 'operator',
        area_gudang: whA.name
      });

      const opUnassigned = await createAndActivateUser(adminClient, adminCsrf, {
        name: `Operator Kosong ${SUFFIX}`,
        username: `op_none_${SUFFIX}`,
        email: `op_none_${SUFFIX}@test.acm.local`,
        role: 'operator',
        area_gudang: 'Gudang Utama'
      });
      await pool.query('UPDATE users SET area_gudang = NULL WHERE id = ?', [opUnassigned.id]);

      const pimpinan = await createAndActivateUser(adminClient, adminCsrf, {
        name: `Pimpinan ${SUFFIX}`,
        username: `pimp_${SUFFIX}`,
        email: `pimp_${SUFFIX}@test.acm.local`,
        role: 'pimpinan',
        area_gudang: null
      });

      // Scoped Operator sees ONLY WH-A in list & summary
      const opList = await opScoped.client.get('/api/warehouses?status=all');
      assert.strictEqual(opList.status, 200);
      assert.strictEqual(opList.json.warehouses.length, 1);
      assert.strictEqual(opList.json.warehouses[0].id, whA.id);

      const opSummary = await opScoped.client.get('/api/warehouses/summary');
      assert.strictEqual(opSummary.status, 200);
      assert.strictEqual(opSummary.json.summary.total_warehouses, 1);
      assert.strictEqual(opSummary.json.summary.total_areas, 2);

      // Scoped Operator allowed on WH-A & areaA1
      assert.strictEqual((await opScoped.client.get(`/api/warehouses/${whA.id}`)).status, 200);
      assert.strictEqual((await opScoped.client.get(`/api/warehouses/${whA.id}/areas`)).status, 200);
      assert.strictEqual((await opScoped.client.get(`/api/warehouses/${whA.id}/items`)).status, 200);
      assert.strictEqual((await opScoped.client.get(`/api/areas/${areaA1.id}/items`)).status, 200);

      // Scoped Operator blocked (403) on WH-B & areaOtherWh
      for (const deniedUrl of [
        `/api/warehouses/${whB.id}`,
        `/api/warehouses/${whB.id}/areas`,
        `/api/warehouses/${whB.id}/items`,
        `/api/warehouses/${whB.id}/stock`,
        `/api/areas/${areaOtherWh.id}/items`,
        `/api/areas/${areaOtherWh.id}/stock`
      ]) {
        const dRes = await opScoped.client.get(deniedUrl);
        assert.strictEqual(dRes.status, 403, `Expected 403 on ${deniedUrl}, got ${dRes.status}`);
      }

      // Unassigned Operator sees 0 warehouses and 403 on detail
      const noneList = await opUnassigned.client.get('/api/warehouses?status=all');
      assert.strictEqual(noneList.status, 200);
      assert.strictEqual(noneList.json.warehouses.length, 0);
      assert.strictEqual((await opUnassigned.client.get(`/api/warehouses/${whA.id}`)).status, 403);

      // Pimpinan can read ALL warehouses & areas
      const pimpList = await pimpinan.client.get('/api/warehouses?status=all&limit=100');
      assert.strictEqual(pimpList.status, 200);
      assert(pimpList.json.warehouses.some((w) => w.id === whA.id));
      assert(pimpList.json.warehouses.some((w) => w.id === whB.id));
      assert.strictEqual((await pimpinan.client.get(`/api/warehouses/${whB.id}`)).status, 200);

      // Neither Operator nor Pimpinan can mutate warehouses or areas
      for (const actor of [opScoped, pimpinan]) {
        assert.strictEqual(
          (await actor.client.post('/api/warehouses', { code: 'DENY1', name: 'Deny 1' }, actor.csrf)).status,
          403
        );
        assert.strictEqual(
          (await actor.client.patch(`/api/warehouses/${whA.id}`, { name: 'Deny Edit' }, actor.csrf)).status,
          403
        );
        assert.strictEqual(
          (await actor.client.post(`/api/warehouses/${whA.id}/areas`, { code: 'D1', name: 'Deny Area' }, actor.csrf)).status,
          403
        );
        assert.strictEqual(
          (await actor.client.patch(`/api/areas/${areaA1.id}`, { name: 'Deny Edit' }, actor.csrf)).status,
          403
        );
      }
    });

    await test('Frontend files, sidebar links, API config & zero-regression isolation contracts', async () => {
      const rootDir = path.join(__dirname, '..', '..');
      const gudangHtml = fs.readFileSync(path.join(rootDir, 'gudang.html'), 'utf8');
      const gudangCss = fs.readFileSync(path.join(rootDir, 'gudang.css'), 'utf8');
      const gudangJs = fs.readFileSync(path.join(rootDir, 'gudang.js'), 'utf8');
      const dashboardCss = fs.readFileSync(path.join(rootDir, 'dashboard.css'), 'utf8');

      assert(gudangHtml.includes('id="warehouseListView"') && gudangHtml.includes('id="warehouseDetailView"'));
      assert(gudangHtml.includes('id="warehouseModalBackdrop"') && gudangHtml.includes('id="areaModalBackdrop"'));
      assert(gudangHtml.includes('id="areaDetailModalBackdrop"'));
      assert(gudangHtml.includes('id="navManageUserItem"'));
      assert(gudangHtml.indexOf('src="api-config.js"') < gudangHtml.indexOf('src="gudang.js"'));
      assert(!gudangJs.includes('12 / 18') && !gudangJs.includes("'248'") && !gudangJs.includes("'18'"));
      assert(gudangCss.includes('.stat-grid-4') && gudangCss.includes('.gudang-info-card'));
      assert(!dashboardCss.includes('gudang-info-card'));

      for (const page of [
        'dashboard.html',
        'detail-opname.html',
        'data-barang.html',
        'laporan.html',
        'manage-user.html'
      ]) {
        const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
        assert(html.includes('href="gudang.html"'), `${page} sidebar must link Gudang to gudang.html`);
        assert(!html.includes('href="#" class="nav-link">\r\n                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\r\n                  <path d="M3 9l9-7'), `${page} still has dead href="#" on Gudang`);
      }
    });
  } finally {
    await cleanup();
    const [[afterUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
    console.log(`\n[Cleanup] Users preserved check: ${afterUsers.cnt}/${baselineUsers.cnt}`);
    assert.strictEqual(Number(afterUsers.cnt), Number(baselineUsers.cnt), 'User count drifted after test cleanup');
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
