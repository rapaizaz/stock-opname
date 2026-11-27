/**
 * =============================================================================
 * PHASE 02.2, 02.3, 02.4 VERIFICATION SUITE
 * Tests Data Master APIs (/api/categories, /api/units, /api/items),
 * Warehouse & Area APIs (/api/warehouses, /api/areas),
 * Multi-area Decimal Inventory Balances, Soft Delete/Restore, RBAC, CSRF,
 * and Transactional Row Locking / Optimistic Version Concurrency.
 * =============================================================================
 */

process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const assert = require('assert');
const http = require('http');

const app = require('../server');
const { pool } = require('../config/database');

const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const SUFFIX = Date.now().toString().slice(-6);
const TEMP_PASSWORD = 'TempP2@2026Strong!';
const USER_NEW_PASSWORD = 'Phase2User#2026Strong!';

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdUserIds = [];
const createdItemIds = [];
const createdAreaIds = [];
const createdWarehouseIds = [];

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
        if (!reqHeaders['Content-Type']) {
          reqHeaders['Content-Type'] = 'application/json';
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
                const name = pair.slice(0, eqIdx);
                const val = pair.slice(eqIdx + 1);
                if (!val) {
                  delete cookiePairs[name];
                } else {
                  cookiePairs[name] = val;
                }
              }
            });
            cookieHeader = Object.entries(cookiePairs)
              .map(([k, v]) => `${k}=${v}`)
              .join('; ');
          }

          let rawBody = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            rawBody += chunk;
          });
          res.on('end', () => {
            let json = null;
            try {
              json = rawBody ? JSON.parse(rawBody) : null;
            } catch (_e) {
              json = null;
            }
            resolve({
              status: res.statusCode,
              headers: res.headers,
              text: rawBody,
              json
            });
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
    patch: (p, body, opts = {}) => request('PATCH', p, { ...opts, body }),
    del: (p, opts = {}) => request('DELETE', p, opts),
    clearCookie: () => {
      cookieHeader = '';
    }
  };
}

async function createAndActivateUser(adminClient, adminCsrf, { name, username, email, role, area_gudang = null }) {
  const createRes = await adminClient.post(
    '/api/users',
    {
      name,
      username,
      email,
      role,
      area_gudang,
      temporaryPassword: TEMP_PASSWORD,
      confirmPassword: TEMP_PASSWORD
    },
    { headers: { 'X-CSRF-Token': adminCsrf } }
  );
  assert.strictEqual(createRes.status, 201, `Create test user ${username} failed: ${createRes.text}`);
  const userId = createRes.json.user.id;
  createdUserIds.push(userId);

  const client = createHttpClient();
  const loginRes = await client.post('/api/auth/login', {
    username,
    password: TEMP_PASSWORD
  });
  assert.strictEqual(loginRes.status, 200, `Login test user ${username} failed`);
  let csrfToken = loginRes.json.csrfToken;

  if (loginRes.json.mustChangePassword) {
    const chgRes = await client.post(
      '/api/auth/change-temporary-password',
      {
        currentPassword: TEMP_PASSWORD,
        newPassword: USER_NEW_PASSWORD,
        confirmPassword: USER_NEW_PASSWORD
      },
      { headers: { 'X-CSRF-Token': csrfToken } }
    );
    assert.strictEqual(chgRes.status, 200, `Change temp password failed for ${username}: ${chgRes.text}`);

    client.clearCookie();
    const reLoginRes = await client.post('/api/auth/login', {
      username,
      password: USER_NEW_PASSWORD
    });
    assert.strictEqual(reLoginRes.status, 200, `Re-login after password change failed for ${username}`);
    csrfToken = reLoginRes.json.csrfToken;
  }

  return { client, csrfToken, userId };
}

async function cleanupTestArtifacts() {
  if (createdItemIds.length > 0) {
    const ph = createdItemIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM inventory_movements WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(`DELETE FROM inventory_balances WHERE item_id IN (${ph})`, createdItemIds);
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'items' AND entity_id IN (${ph})`, createdItemIds);
    await pool.query(`DELETE FROM items WHERE id IN (${ph})`, createdItemIds);
  }
  if (createdAreaIds.length > 0) {
    const ph = createdAreaIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouse_areas' AND entity_id IN (${ph})`,
      createdAreaIds
    );
    await pool.query(`DELETE FROM warehouse_areas WHERE id IN (${ph})`, createdAreaIds);
  }
  if (createdWarehouseIds.length > 0) {
    const ph = createdWarehouseIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouses' AND entity_id IN (${ph})`,
      createdWarehouseIds
    );
    await pool.query(`DELETE FROM warehouses WHERE id IN (${ph})`, createdWarehouseIds);
  }
  if (createdUserIds.length > 0) {
    const ph = createdUserIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM sessions WHERE data LIKE ?`, [`%p2inv_${SUFFIX}%`]).catch(() => {});
    await pool.query(`DELETE FROM audit_logs WHERE target_user_id IN (${ph}) OR actor_id IN (${ph})`, [
      ...createdUserIds,
      ...createdUserIds
    ]);
    await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('O-STOCK ACM - PHASE 02.2 / 02.3 / 02.4 INVENTORY, WAREHOUSE & MASTER API TESTS');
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
  let categories = [];
  let units = [];
  let existingArea = null;
  let createdWarehouse = null;
  let areaRakA1 = null;
  let areaRakB2 = null;
  let itemPcs = null;
  let itemKg = null;
  let itemDupBarcode = null;
  let opSession = null;
  let pimpSession = null;

  try {
    // -------------------------------------------------------------------------
    // 1. UNAUTHENTICATED + ADMIN LOGIN + REFERENCE ENDPOINTS
    // -------------------------------------------------------------------------
    await test('Unauthenticated access to inventory/warehouse/reference APIs blocked (401)', async () => {
      const endpoints = ['/api/categories', '/api/units', '/api/items', '/api/warehouses', '/api/areas/1/stock'];
      for (const ep of endpoints) {
        const res = await anonClient.get(ep);
        assert.strictEqual(res.status, 401, `Expected 401 on ${ep}, got ${res.status}`);
      }
    });

    await test('Admin logs in and fetches categories + units (including decimal KG unit)', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200, `Admin login failed: ${loginRes.text}`);
      adminCsrf = loginRes.json.csrfToken;
      assert(adminCsrf, 'Missing admin csrfToken');

      const catRes = await adminClient.get('/api/categories');
      assert.strictEqual(catRes.status, 200);
      assert(Array.isArray(catRes.json.categories) && catRes.json.categories.length >= 4);
      categories = catRes.json.categories;

      const unitRes = await adminClient.get('/api/units');
      assert.strictEqual(unitRes.status, 200);
      assert(Array.isArray(unitRes.json.units) && unitRes.json.units.length >= 6);
      units = unitRes.json.units;

      const kgUnit = units.find((u) => String(u.code).toUpperCase() === 'KG');
      assert(kgUnit && kgUnit.allow_decimal === true, 'KG unit must allow decimals');
    });

    await test('CSRF Guard: Admin POST /api/warehouses & POST /api/items rejected without X-CSRF-Token (403)', async () => {
      const wRes = await adminClient.post('/api/warehouses', {
        code: `WH-${SUFFIX}`,
        name: `Gudang Test ${SUFFIX}`
      });
      assert.strictEqual(wRes.status, 403);

      const iRes = await adminClient.post('/api/items', {
        item_code: `BRG-${SUFFIX}`,
        name: 'No CSRF Item',
        category_id: categories[0].id,
        unit_id: units[0].id
      });
      assert.strictEqual(iRes.status, 403);
    });

    // -------------------------------------------------------------------------
    // 2. WAREHOUSE & AREA MANAGEMENT (02.3)
    // -------------------------------------------------------------------------
    await test('Warehouse CRUD: create, duplicate code/name rejection (409), update, list with areas', async () => {
      const existingWhRes = await adminClient.get('/api/warehouses?includeAreas=true');
      assert.strictEqual(existingWhRes.status, 200);
      assert(existingWhRes.json.warehouses.length >= 3, 'Expected seeded warehouses');
      const seededWhWithArea = existingWhRes.json.warehouses.find((w) => Array.isArray(w.areas) && w.areas.length > 0);
      assert(seededWhWithArea, 'Expected seeded warehouse with at least 1 area');
      existingArea = seededWhWithArea.areas[0];

      const createRes = await adminClient.post(
        '/api/warehouses',
        {
          code: `GDG-T${SUFFIX}`,
          name: `Gudang Distribusi ${SUFFIX}`,
          location: 'Plant C Bekasi',
          description: 'Gudang pengujian Phase 02'
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(createRes.status, 201, createRes.text);
      createdWarehouse = createRes.json.warehouse;
      createdWarehouseIds.push(createdWarehouse.id);

      const dupCodeRes = await adminClient.post(
        '/api/warehouses',
        { code: createdWarehouse.code, name: `Nama Berbeda ${SUFFIX}` },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupCodeRes.status, 409);

      const dupNameRes = await adminClient.post(
        '/api/warehouses',
        { code: `GDG-D${SUFFIX}`, name: createdWarehouse.name },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupNameRes.status, 409);

      const updRes = await adminClient.patch(
        `/api/warehouses/${createdWarehouse.id}`,
        { name: `Gudang Distribusi Utama ${SUFFIX}` },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(updRes.status, 200, updRes.text);
      createdWarehouse = updRes.json.warehouse;
      assert.strictEqual(createdWarehouse.name, `Gudang Distribusi Utama ${SUFFIX}`);
    });

    await test('Area CRUD: create multi-area Rak A1 & Rak B2, formatted Gudang / Area display, 404 invalid WH & 409 duplicate', async () => {
      const badWhRes = await adminClient.post(
        '/api/warehouses/999999/areas',
        { code: `ERR-${SUFFIX}`, name: 'Area Invalid WH' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(badWhRes.status, 404);

      const rA1 = await adminClient.post(
        `/api/warehouses/${createdWarehouse.id}/areas`,
        { code: `RAK-A1-${SUFFIX}`, name: 'Rak A1' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(rA1.status, 201, rA1.text);
      areaRakA1 = rA1.json.area;
      createdAreaIds.push(areaRakA1.id);
      assert.strictEqual(areaRakA1.display_location, `${createdWarehouse.name} / Rak A1`);

      const rB2 = await adminClient.post(
        `/api/warehouses/${createdWarehouse.id}/areas`,
        { code: `RAK-B2-${SUFFIX}`, name: 'Rak B2' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(rB2.status, 201, rB2.text);
      areaRakB2 = rB2.json.area;
      createdAreaIds.push(areaRakB2.id);

      const dupAreaRes = await adminClient.post(
        `/api/warehouses/${createdWarehouse.id}/areas`,
        { code: areaRakA1.code, name: 'Rak Lain' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupAreaRes.status, 409);

      const updAreaRes = await adminClient.patch(
        `/api/areas/${areaRakB2.id}`,
        { name: 'Rak B2 (Zone Timur)' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(updAreaRes.status, 200, updAreaRes.text);
      areaRakB2 = updAreaRes.json.area;
      assert.strictEqual(areaRakB2.display_location, `${createdWarehouse.name} / Rak B2 (Zone Timur)`);

      const listAreasRes = await adminClient.get(`/api/warehouses/${createdWarehouse.id}/areas`);
      assert.strictEqual(listAreasRes.status, 200);
      assert.strictEqual(listAreasRes.json.areas.length, 2);
    });

    // -------------------------------------------------------------------------
    // 3. DATA MASTER & MULTI-AREA DECIMAL INVENTORY (02.2 + 02.4)
    // -------------------------------------------------------------------------
    await test('Multi-Area Item Creation: integer PCS item across 3 areas (2 warehouses) + accurate SQL total_stock', async () => {
      const pcsUnit = units.find((u) => !u.allow_decimal);
      const cat = categories[0];

      // Integer unit rejects fractional quantity
      const fracRejectRes = await adminClient.post(
        '/api/items',
        {
          item_code: `BADF-${SUFFIX}`,
          name: 'Integer Unit With Fraction',
          category_id: cat.id,
          unit_id: pcsUnit.id,
          opening_balances: [{ warehouse_area_id: areaRakA1.id, quantity: 5.5 }]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(fracRejectRes.status, 400);

      const createItemRes = await adminClient.post(
        '/api/items',
        {
          item_code: `ITM-${SUFFIX}-1`,
          barcode: `8991234${SUFFIX}`,
          name: 'Bracket Aluminium CNC',
          category_id: cat.id,
          unit_id: pcsUnit.id,
          min_stock: 5,
          description: 'Komponen braket multi-gudang',
          opening_balances: [
            { warehouse_area_id: areaRakA1.id, quantity: 15 },
            { warehouse_area_id: areaRakB2.id, quantity: 10 },
            { warehouse_area_id: existingArea.id, quantity: 5 }
          ]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(createItemRes.status, 201, createItemRes.text);
      itemPcs = createItemRes.json.item;
      createdItemIds.push(itemPcs.id);

      assert.strictEqual(itemPcs.total_stock, 30);
      assert.strictEqual(itemPcs.locations_count, 3);
      assert(itemPcs.locations_summary.includes(`${createdWarehouse.name} / Rak A1`));
      assert(itemPcs.locations_summary.includes(existingArea.display_location));

      const locRes = await adminClient.get(`/api/items/${itemPcs.id}/locations`);
      assert.strictEqual(locRes.status, 200);
      assert.strictEqual(locRes.json.locations.length, 3);
      assert.strictEqual(locRes.json.total_stock, 30);
    });

    await test('Decimal KG item multi-area precision (no floating-point drift) & unique non-NULL / multi-NULL barcode support', async () => {
      const kgUnit = units.find((u) => String(u.code).toUpperCase() === 'KG');
      const rawCat = categories[0];

      const kgRes = await adminClient.post(
        '/api/items',
        {
          item_code: `KG-${SUFFIX}-2`,
          barcode: null, // nullable barcode must be supported cleanly
          name: 'Resin Polymer Grade A',
          category_id: rawCat.id,
          unit_id: kgUnit.id,
          min_stock: 2.5,
          opening_balances: [
            { warehouse_area_id: areaRakA1.id, quantity: 12.375 },
            { warehouse_area_id: areaRakB2.id, quantity: 7.625 }
          ]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(kgRes.status, 201, kgRes.text);
      itemKg = kgRes.json.item;
      createdItemIds.push(itemKg.id);
      assert.strictEqual(itemKg.total_stock, 20);
      assert.strictEqual(itemKg.allow_decimal, true);

      // Duplicate item_code must be rejected with 409
      const dupCodeRes = await adminClient.post(
        '/api/items',
        {
          item_code: itemKg.item_code,
          name: 'Duplikat Kode Barang',
          category_id: rawCat.id,
          unit_id: kgUnit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupCodeRes.status, 409);

      // Duplicate non-NULL barcode must be rejected with 409 DUPLICATE_BARCODE
      const dupBarcodeRes = await adminClient.post(
        '/api/items',
        {
          item_code: `KG-${SUFFIX}-DUPBAR`,
          barcode: `8991234${SUFFIX}`,
          name: 'Resin Duplikat Barcode',
          category_id: rawCat.id,
          unit_id: kgUnit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(dupBarcodeRes.status, 409, dupBarcodeRes.text);
      assert.strictEqual(dupBarcodeRes.json.code, 'DUPLICATE_BARCODE');

      // Multiple items with NULL barcode are allowed cleanly
      const sameBarcodeRes = await adminClient.post(
        '/api/items',
        {
          item_code: `KG-${SUFFIX}-3`,
          barcode: null,
          name: 'Resin Variant Shared Barcode',
          category_id: rawCat.id,
          unit_id: kgUnit.id
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(sameBarcodeRes.status, 201, sameBarcodeRes.text);
      itemDupBarcode = sameBarcodeRes.json.item;
      createdItemIds.push(itemDupBarcode.id);
    });

    await test('Search, category filter, warehouse filter, pagination, warehouse/area stock views & item update', async () => {
      const searchRes = await adminClient.get(`/api/items?search=${encodeURIComponent(SUFFIX)}&limit=2&page=1`);
      assert.strictEqual(searchRes.status, 200);
      assert.strictEqual(searchRes.json.items.length, 2);
      assert(searchRes.json.pagination.totalItems >= 3);
      assert(searchRes.json.pagination.totalPages >= 2);

      const whFilterRes = await adminClient.get(`/api/items?warehouse_id=${createdWarehouse.id}`);
      assert.strictEqual(whFilterRes.status, 200);
      assert(whFilterRes.json.items.some((i) => i.id === itemPcs.id));
      assert(whFilterRes.json.items.some((i) => i.id === itemKg.id));

      const whStockRes = await adminClient.get(`/api/warehouses/${createdWarehouse.id}/stock`);
      assert.strictEqual(whStockRes.status, 200);
      assert(whStockRes.json.balances.length >= 4);
      assert(whStockRes.json.balances.every((b) => String(b.display_location).includes(' / ')));

      const areaStockRes = await adminClient.get(`/api/areas/${areaRakA1.id}/stock`);
      assert.strictEqual(areaStockRes.status, 200);
      assert.strictEqual(areaStockRes.json.area.display_location, `${createdWarehouse.name} / Rak A1`);
      assert.strictEqual(areaStockRes.json.balances.length, 2);

      const updItemRes = await adminClient.patch(
        `/api/items/${itemDupBarcode.id}`,
        { name: 'Resin Variant Updated', min_stock: 1.25 },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(updItemRes.status, 200);
      assert.strictEqual(updItemRes.json.item.name, 'Resin Variant Updated');
      assert.strictEqual(updItemRes.json.item.min_stock, 1.25);
    });

    // -------------------------------------------------------------------------
    // 4. SOFT DELETE (BR-04), ACTIVE STOCK GUARD & RESTORE
    // -------------------------------------------------------------------------
    await test('BR-04: Soft delete blocked on active stock (409 ITEM_HAS_ACTIVE_STOCK), allowed at 0 stock & restorable', async () => {
      // Cannot archive while stock exists
      const blockRes = await adminClient.del(`/api/items/${itemKg.id}`, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(blockRes.status, 409);
      assert.strictEqual(blockRes.json.code, 'ITEM_HAS_ACTIVE_STOCK');

      // Zero out itemDupBarcode? It already has 0 stock; let's test zeroing itemKg first to confirm balance cleanup
      for (const areaId of [areaRakA1.id, areaRakB2.id]) {
        const zRes = await adminClient.post(
          `/api/items/${itemKg.id}/locations`,
          { warehouse_area_id: areaId, quantity: 0, notes: 'Kosongkan sebelum arsip' },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        );
        assert.strictEqual(zRes.status, 200, zRes.text);
      }

      const delRes = await adminClient.del(`/api/items/${itemKg.id}`, {
        headers: { 'X-CSRF-Token': adminCsrf }
      });
      assert.strictEqual(delRes.status, 200, delRes.text);
      assert.strictEqual(delRes.json.item.is_active, false);

      // Excluded from default active list
      const defList = await adminClient.get(`/api/items?search=${encodeURIComponent(itemKg.item_code)}`);
      assert.strictEqual(defList.status, 200);
      assert.strictEqual(defList.json.items.length, 0, 'Archived item must not appear in default active listing');

      // Admin sees via status=inactive
      const archList = await adminClient.get(
        `/api/items?status=inactive&search=${encodeURIComponent(itemKg.item_code)}`
      );
      assert.strictEqual(archList.status, 200);
      assert.strictEqual(archList.json.items.length, 1);

      // Restore back to active
      const restRes = await adminClient.patch(
        `/api/items/${itemKg.id}/restore`,
        {},
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(restRes.status, 200, restRes.text);
      assert.strictEqual(restRes.json.item.is_active, true);

      const postRestList = await adminClient.get(`/api/items?search=${encodeURIComponent(itemKg.item_code)}`);
      assert.strictEqual(postRestList.json.items.length, 1);
    });

    // -------------------------------------------------------------------------
    // 5. CONCURRENCY: OPTIMISTIC VERSION LOCKING & SERIALIZED ROW-LOCKED DELTAS
    // -------------------------------------------------------------------------
    await test('Concurrency: expected_version blocks stale update (409 STALE_STOCK_CONFLICT) & row locks prevent lost delta updates', async () => {
      const locBefore = await adminClient.get(`/api/items/${itemPcs.id}/locations`);
      const targetLoc = locBefore.json.locations.find((l) => l.warehouse_area_id === areaRakA1.id);
      assert(targetLoc, 'Expected areaRakA1 balance for itemPcs');
      const initialQty = targetLoc.quantity; // 15
      const initialVersion = targetLoc.version;

      // Race 2 requests using the SAME expected_version
      const [resA, resB] = await Promise.all([
        adminClient.post(
          `/api/items/${itemPcs.id}/locations`,
          { warehouse_area_id: areaRakA1.id, delta: 4, expected_version: initialVersion },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        ),
        adminClient.post(
          `/api/items/${itemPcs.id}/locations`,
          { warehouse_area_id: areaRakA1.id, delta: 7, expected_version: initialVersion },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        )
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepStrictEqual(statuses, [200, 409], `Expected [200, 409], got [${statuses.join(', ')}]`);
      const conflictRes = resA.status === 409 ? resA : resB;
      const winRes = resA.status === 200 ? resA : resB;
      assert.strictEqual(conflictRes.json.code, 'STALE_STOCK_CONFLICT');
      const expectedAfterWinner = winRes === resA ? initialQty + 4 : initialQty + 7;

      // Parallel row-locked deltas without expected_version must serialize cleanly with zero lost updates
      const deltaResults = await Promise.all([
        adminClient.post(
          `/api/items/${itemPcs.id}/locations`,
          { warehouse_area_id: areaRakA1.id, delta: 2 },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        ),
        adminClient.post(
          `/api/items/${itemPcs.id}/locations`,
          { warehouse_area_id: areaRakA1.id, delta: 3 },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        ),
        adminClient.post(
          `/api/items/${itemPcs.id}/locations`,
          { warehouse_area_id: areaRakA1.id, delta: -1 },
          { headers: { 'X-CSRF-Token': adminCsrf } }
        )
      ]);
      for (const r of deltaResults) {
        assert.strictEqual(r.status, 200, `Delta update failed: ${r.text}`);
      }

      const locAfter = await adminClient.get(`/api/items/${itemPcs.id}/locations`);
      const updatedLoc = locAfter.json.locations.find((l) => l.warehouse_area_id === areaRakA1.id);
      assert.strictEqual(updatedLoc.quantity, expectedAfterWinner + 4); // +2 +3 -1 = +4

      // Negative balance guard
      const negRes = await adminClient.post(
        `/api/items/${itemPcs.id}/locations`,
        { warehouse_area_id: areaRakA1.id, delta: -9999 },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(negRes.status, 400);
      assert.strictEqual(negRes.json.code, 'INSUFFICIENT_STOCK');
    });

    // -------------------------------------------------------------------------
    // 6. RBAC: OPERATOR & PIMPINAN READ-ONLY ACCESS + MUTATION BLOCKS
    // -------------------------------------------------------------------------
    await test('RBAC: Operator & Pimpinan can read catalogs/warehouses, blocked (403) from mutations & archived filter', async () => {
      opSession = await createAndActivateUser(adminClient, adminCsrf, {
        name: 'Phase2 Test Operator',
        username: `p2op_${SUFFIX}`,
        email: `p2op.${SUFFIX}@adityacreatives.co.id`,
        role: 'operator',
        area_gudang: 'Gudang Utama'
      });

      pimpSession = await createAndActivateUser(adminClient, adminCsrf, {
        name: 'Phase2 Test Pimpinan',
        username: `p2pimp_${SUFFIX}`,
        email: `p2pimp.${SUFFIX}@adityacreatives.co.id`,
        role: 'pimpinan'
      });

      // Operator & Pimpinan read access succeeds
      assert.strictEqual((await opSession.client.get('/api/items')).status, 200);
      assert.strictEqual((await opSession.client.get('/api/warehouses?includeAreas=true')).status, 200);
      assert.strictEqual((await pimpSession.client.get('/api/categories')).status, 200);
      assert.strictEqual((await pimpSession.client.get('/api/units')).status, 200);

      // Operator blocked from viewing archived items
      assert.strictEqual((await opSession.client.get('/api/items?status=inactive')).status, 403);
      assert.strictEqual((await pimpSession.client.get('/api/items?status=all')).status, 403);

      // Archive itemDupBarcode as Admin then check Operator gets 404 on show/:id
      await adminClient.del(`/api/items/${itemDupBarcode.id}`, { headers: { 'X-CSRF-Token': adminCsrf } });
      assert.strictEqual((await opSession.client.get(`/api/items/${itemDupBarcode.id}`)).status, 404);

      // Mutations forbidden for Operator and Pimpinan
      for (const actor of [opSession, pimpSession]) {
        const hdr = { headers: { 'X-CSRF-Token': actor.csrfToken } };
        assert.strictEqual(
          (
            await actor.client.post(
              '/api/items',
              { item_code: `NO-${SUFFIX}`, name: 'Denied', category_id: categories[0].id, unit_id: units[0].id },
              hdr
            )
          ).status,
          403
        );
        assert.strictEqual(
          (await actor.client.patch(`/api/items/${itemPcs.id}`, { name: 'Denied Edit' }, hdr)).status,
          403
        );
        assert.strictEqual((await actor.client.del(`/api/items/${itemPcs.id}`, hdr)).status, 403);
        assert.strictEqual((await actor.client.patch(`/api/items/${itemDupBarcode.id}/restore`, {}, hdr)).status, 403);
        assert.strictEqual(
          (
            await actor.client.post(
              '/api/warehouses',
              { code: `WHX-${SUFFIX}`, name: 'Denied WH' },
              hdr
            )
          ).status,
          403
        );
        assert.strictEqual(
          (
            await actor.client.post(
              `/api/warehouses/${createdWarehouse.id}/areas`,
              { code: `ARX-${SUFFIX}`, name: 'Denied Area' },
              hdr
            )
          ).status,
          403
        );
        assert.strictEqual(
          (await actor.client.patch(`/api/areas/${areaRakA1.id}`, { name: 'Denied' }, hdr)).status,
          403
        );
      }
    });
  } finally {
    await cleanupTestArtifacts();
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
    await cleanupTestArtifacts();
    await pool.end();
  } catch (_e) {}
  process.exit(1);
});
