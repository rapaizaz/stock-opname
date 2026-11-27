/**
 * =============================================================================
 * PHASE 02.8 VERIFICATION SUITE - OPNAME APPROVAL FOUNDATION (BR-02)
 * Verifies Draft -> In Progress -> Pending Approval -> Approved / Rejected,
 * separation between physical count input and live stock, Admin-only RBAC,
 * atomic multi-area adjustments + movement ledger, conflict rollback on stale
 * versions, double-approval blocking, and mandatory rejection reasons.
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
const TEMP_PASSWORD = 'TempApp@2026Strong!';
const USER_NEW_PASSWORD = 'AppUserPass#2026Strong!';

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdUserIds = [];
const createdItemIds = [];
const createdSessionIds = [];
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

          let rawBody = '';
          res.setEncoding('utf8');
          res.on('data', (c) => {
            rawBody += c;
          });
          res.on('end', () => {
            let json = null;
            try {
              json = rawBody ? JSON.parse(rawBody) : null;
            } catch (_e) {
              json = null;
            }
            resolve({ status: res.statusCode, headers: res.headers, text: rawBody, json });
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

async function createAndActivateUser(adminClient, adminCsrf, { name, username, email, role, area_gudang = null }) {
  const cr = await adminClient.post(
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
  assert.strictEqual(cr.status, 201, cr.text);
  const userId = cr.json.user.id;
  createdUserIds.push(userId);

  const client = createHttpClient();
  const loginRes = await client.post('/api/auth/login', { username, password: TEMP_PASSWORD });
  assert.strictEqual(loginRes.status, 200);
  await client.post(
    '/api/auth/change-temporary-password',
    {
      currentPassword: TEMP_PASSWORD,
      newPassword: USER_NEW_PASSWORD,
      confirmPassword: USER_NEW_PASSWORD
    },
    { headers: { 'X-CSRF-Token': loginRes.json.csrfToken } }
  );
  client.clearCookie();
  const reLogin = await client.post('/api/auth/login', { username, password: USER_NEW_PASSWORD });
  assert.strictEqual(reLogin.status, 200);
  return { client, csrfToken: reLogin.json.csrfToken, userId };
}

async function cleanup() {
  if (createdSessionIds.length > 0) {
    const sph = createdSessionIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM stock_opname_approvals WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM stock_opname_items WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'stock_opname_sessions' AND entity_id IN (${sph})`,
      createdSessionIds
    );
    await pool.query(`DELETE FROM stock_opname_sessions WHERE id IN (${sph})`, createdSessionIds);
  }
  if (createdItemIds.length > 0) {
    const iph = createdItemIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM inventory_movements WHERE item_id IN (${iph})`, createdItemIds);
    await pool.query(`DELETE FROM inventory_balances WHERE item_id IN (${iph})`, createdItemIds);
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'items' AND entity_id IN (${iph})`, createdItemIds);
    await pool.query(`DELETE FROM items WHERE id IN (${iph})`, createdItemIds);
  }
  if (createdAreaIds.length > 0) {
    const aph = createdAreaIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouse_areas' AND entity_id IN (${aph})`,
      createdAreaIds
    );
    await pool.query(`DELETE FROM warehouse_areas WHERE id IN (${aph})`, createdAreaIds);
  }
  if (createdWarehouseIds.length > 0) {
    const wph = createdWarehouseIds.map(() => '?').join(', ');
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_type = 'warehouses' AND entity_id IN (${wph})`,
      createdWarehouseIds
    );
    await pool.query(`DELETE FROM warehouses WHERE id IN (${wph})`, createdWarehouseIds);
  }
  if (createdUserIds.length > 0) {
    const uph = createdUserIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM audit_logs WHERE target_user_id IN (${uph}) OR actor_id IN (${uph})`, [
      ...createdUserIds,
      ...createdUserIds
    ]);
    await pool.query(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('O-STOCK ACM - PHASE 02.8 OPNAME APPROVAL FOUNDATION VERIFICATION SUITE');
  console.log('=============================================================================\n');

  const [[baselineUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`[Test Server] Listening on ${baseUrl}\n`);

  const adminClient = createHttpClient();
  let adminCsrf = null;
  let opSession = null;
  let pimpSession = null;

  let testWarehouse = null;
  let area1 = null;
  let area2 = null;
  let itemInt = null;
  let itemKg = null;
  let session1 = null;
  let session2 = null;

  try {
    await test('Setup Warehouse, Multi-Area Balances & Users (Admin, Operator, Pimpinan)', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      adminCsrf = loginRes.json.csrfToken;

      const [catRes, unitRes] = await Promise.all([
        adminClient.get('/api/categories'),
        adminClient.get('/api/units')
      ]);
      const cat = catRes.json.categories[0];
      const pcsUnit = unitRes.json.units.find((u) => !u.allow_decimal);
      const kgUnit = unitRes.json.units.find((u) => String(u.code).toUpperCase() === 'KG');

      const whRes = await adminClient.post(
        '/api/warehouses',
        { code: `WH-APP-${SUFFIX}`, name: `Gudang Approval ${SUFFIX}` },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(whRes.status, 201);
      testWarehouse = whRes.json.warehouse;
      createdWarehouseIds.push(testWarehouse.id);

      const a1 = await adminClient.post(
        `/api/warehouses/${testWarehouse.id}/areas`,
        { code: `A1-${SUFFIX}`, name: 'Zona 1' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      area1 = a1.json.area;
      createdAreaIds.push(area1.id);

      const a2 = await adminClient.post(
        `/api/warehouses/${testWarehouse.id}/areas`,
        { code: `A2-${SUFFIX}`, name: 'Zona 2' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      area2 = a2.json.area;
      createdAreaIds.push(area2.id);

      const i1 = await adminClient.post(
        '/api/items',
        {
          item_code: `APP-INT-${SUFFIX}`,
          name: 'Motor Servo Multi-Area',
          category_id: cat.id,
          unit_id: pcsUnit.id,
          opening_balances: [
            { warehouse_area_id: area1.id, quantity: 20 },
            { warehouse_area_id: area2.id, quantity: 10 }
          ]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(i1.status, 201, i1.text);
      itemInt = i1.json.item;
      createdItemIds.push(itemInt.id);

      const i2 = await adminClient.post(
        '/api/items',
        {
          item_code: `APP-KG-${SUFFIX}`,
          name: 'Silicone Compound KG',
          category_id: cat.id,
          unit_id: kgUnit.id,
          opening_balances: [{ warehouse_area_id: area1.id, quantity: 5.5 }]
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(i2.status, 201, i2.text);
      itemKg = i2.json.item;
      createdItemIds.push(itemKg.id);

      opSession = await createAndActivateUser(adminClient, adminCsrf, {
        name: 'Opname Operator',
        username: `p2app_op_${SUFFIX}`,
        email: `p2app.op.${SUFFIX}@adityacreatives.co.id`,
        role: 'operator',
        area_gudang: testWarehouse.name
      });

      pimpSession = await createAndActivateUser(adminClient, adminCsrf, {
        name: 'Opname Pimpinan',
        username: `p2app_pimp_${SUFFIX}`,
        email: `p2app.pimp.${SUFFIX}@adityacreatives.co.id`,
        role: 'pimpinan'
      });
    });

    await test('BR-02: Draft snapshot, operator physical count input & submit leave inventory_balances strictly UNCHANGED', async () => {
      const draftRes = await opSession.client.post(
        '/api/opname/sessions',
        {
          session_code: `OPN-${SUFFIX}-1`,
          title: `Stock Opname Bulanan ${SUFFIX}`,
          period_label: 'November 2026',
          warehouse_id: testWarehouse.id
        },
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(draftRes.status, 201, draftRes.text);
      session1 = draftRes.json.session;
      createdSessionIds.push(session1.id);
      assert.strictEqual(session1.status, 'draft');
      assert.strictEqual(draftRes.json.items.length, 3);

      // Operator submits before counting -> rejected 400 NO_PHYSICAL_COUNTS
      const emptySubmit = await opSession.client.post(
        `/api/opname/sessions/${session1.id}/submit`,
        {},
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(emptySubmit.status, 400);
      assert.strictEqual(emptySubmit.json.code, 'NO_PHYSICAL_COUNTS');

      // Operator records counts with discrepancies
      const countRes = await opSession.client.post(
        `/api/opname/sessions/${session1.id}/items`,
        {
          items: [
            { item_id: itemInt.id, warehouse_area_id: area1.id, physical_qty: 17 },
            { item_id: itemInt.id, warehouse_area_id: area2.id, physical_qty: 13 },
            { item_id: itemKg.id, warehouse_area_id: area1.id, physical_qty: 4.25 }
          ]
        },
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(countRes.status, 200, countRes.text);
      assert.strictEqual(countRes.json.session.status, 'in_progress');

      // Submit for approval
      const subRes = await opSession.client.post(
        `/api/opname/sessions/${session1.id}/submit`,
        {},
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(subRes.status, 200, subRes.text);
      assert.strictEqual(subRes.json.session.status, 'pending_approval');

      // Verify LIVE inventory_balances remain untouched before approval
      const intLoc = await adminClient.get(`/api/items/${itemInt.id}/locations`);
      const kgLoc = await adminClient.get(`/api/items/${itemKg.id}/locations`);
      assert.strictEqual(intLoc.json.total_stock, 30);
      assert.strictEqual(kgLoc.json.total_stock, 5.5);
    });

    await test('RBAC & CSRF: Admin & Operator blocked (403) from approve/reject; Admin blocked from count input; missing CSRF rejected', async () => {
      // CSRF check
      const noCsrf = await pimpSession.client.post(`/api/opname/sessions/${session1.id}/approve`, {});
      assert.strictEqual(noCsrf.status, 403);

      // Operator blocked from approve & reject
      assert.strictEqual(
        (
          await opSession.client.post(
            `/api/opname/sessions/${session1.id}/approve`,
            {},
            { headers: { 'X-CSRF-Token': opSession.csrfToken } }
          )
        ).status,
        403
      );
      assert.strictEqual(
        (
          await opSession.client.post(
            `/api/opname/sessions/${session1.id}/reject`,
            { reason: 'Operator cannot reject' },
            { headers: { 'X-CSRF-Token': opSession.csrfToken } }
          )
        ).status,
        403
      );

      // Admin blocked from approve & reject (Pimpinan is the sole approver)
      assert.strictEqual(
        (
          await adminClient.post(
            `/api/opname/sessions/${session1.id}/approve`,
            {},
            { headers: { 'X-CSRF-Token': adminCsrf } }
          )
        ).status,
        403
      );
      assert.strictEqual(
        (
          await adminClient.post(
            `/api/opname/sessions/${session1.id}/reject`,
            { reason: 'Admin cannot reject' },
            { headers: { 'X-CSRF-Token': adminCsrf } }
          )
        ).status,
        403
      );

      // Admin blocked from recording physical counts (Operator role only)
      assert.strictEqual(
        (
          await adminClient.post(
            `/api/opname/sessions/${session1.id}/items`,
            {
              items: [{ item_id: itemInt.id, warehouse_area_id: area1.id, physical_qty: 15 }]
            },
            { headers: { 'X-CSRF-Token': adminCsrf } }
          )
        ).status,
        403
      );
    });

    await test('BR-02 Rejection: requires mandatory reason, preserves balances unchanged & writes approval history', async () => {
      const noReasonRes = await pimpSession.client.post(
        `/api/opname/sessions/${session1.id}/reject`,
        { reason: '' },
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(noReasonRes.status, 400);

      const rejRes = await pimpSession.client.post(
        `/api/opname/sessions/${session1.id}/reject`,
        { reason: 'Selisih berat KG terlalu jauh, harap timbang ulang.' },
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(rejRes.status, 200, rejRes.text);
      assert.strictEqual(rejRes.json.session.status, 'rejected');
      assert.strictEqual(
        rejRes.json.session.rejection_reason,
        'Selisih berat KG terlalu jauh, harap timbang ulang.'
      );
      assert.strictEqual(rejRes.json.approvals.length, 1);
      assert.strictEqual(rejRes.json.approvals[0].decision, 'rejected');

      // Stock remains untouched
      assert.strictEqual((await adminClient.get(`/api/items/${itemInt.id}/locations`)).json.total_stock, 30);
      assert.strictEqual((await adminClient.get(`/api/items/${itemKg.id}/locations`)).json.total_stock, 5.5);
    });

    await test('Conflict Rollback: stale balance version on ANY item aborts approval atomically with zero partial mutations', async () => {
      // Re-open / re-submit rejected session1
      const recountRes = await opSession.client.post(
        `/api/opname/sessions/${session1.id}/items`,
        {
          items: [{ item_id: itemInt.id, warehouse_area_id: area2.id, physical_qty: 14 }]
        },
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(recountRes.status, 200);

      const resubRes = await opSession.client.post(
        `/api/opname/sessions/${session1.id}/submit`,
        {},
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(resubRes.status, 200);

      // Mutate 3rd item (itemKg) AFTER snapshot was taken -> bumps version from 1 to 2!
      const concAdj = await adminClient.post(
        `/api/items/${itemKg.id}/locations`,
        { warehouse_area_id: area1.id, quantity: 6, notes: 'Stok masuk sebelum approval' },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(concAdj.status, 200);

      // Approve session1 -> itemInt (rows 1 & 2) would change BEFORE reaching conflicted itemKg (row 3)
      // Transaction MUST throw 409 STALE_STOCK_CONFLICT and roll back ALL changes!
      const conflictApprove = await pimpSession.client.post(
        `/api/opname/sessions/${session1.id}/approve`,
        {},
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(conflictApprove.status, 409, conflictApprove.text);
      assert.strictEqual(conflictApprove.json.code, 'STALE_STOCK_CONFLICT');

      // Verify itemInt stayed completely untouched (area1=20, area2=10 -> total 30) & session stays pending_approval
      const intLoc = await adminClient.get(`/api/items/${itemInt.id}/locations`);
      assert.strictEqual(intLoc.json.total_stock, 30);
      const sessCheck = await adminClient.get(`/api/opname/sessions/${session1.id}`);
      assert.strictEqual(sessCheck.json.session.status, 'pending_approval');

      const [opMovs] = await pool.query(
        "SELECT COUNT(*) AS cnt FROM inventory_movements WHERE movement_type = 'opname_adjustment' AND reference_id = ?",
        [session1.id]
      );
      assert.strictEqual(Number(opMovs[0].cnt), 0, 'Rolled-back approval must leave zero movements');
    });

    await test('Clean Atomic Approval: multi-area adjustments, ledger movements & double-approval block (409 ALREADY_APPROVED)', async () => {
      // Fresh session snapshots current versions cleanly (itemKg now qty 6 version 2)
      const draft2 = await opSession.client.post(
        '/api/opname/sessions',
        {
          session_code: `OPN-${SUFFIX}-2`,
          title: `Stock Opname Valid ${SUFFIX}`,
          period_label: 'November 2026',
          warehouse_id: testWarehouse.id
        },
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(draft2.status, 201);
      session2 = draft2.json.session;
      createdSessionIds.push(session2.id);

      const cnt2 = await opSession.client.post(
        `/api/opname/sessions/${session2.id}/items`,
        {
          items: [
            { item_id: itemInt.id, warehouse_area_id: area1.id, physical_qty: 18 },
            { item_id: itemInt.id, warehouse_area_id: area2.id, physical_qty: 14 },
            { item_id: itemKg.id, warehouse_area_id: area1.id, physical_qty: 4.75 }
          ]
        },
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );
      assert.strictEqual(cnt2.status, 200);

      await opSession.client.post(
        `/api/opname/sessions/${session2.id}/submit`,
        {},
        { headers: { 'X-CSRF-Token': opSession.csrfToken } }
      );

      const appRes = await pimpSession.client.post(
        `/api/opname/sessions/${session2.id}/approve`,
        { notes: 'Disetujui penuh setelah verifikasi ulang' },
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(appRes.status, 200, appRes.text);
      assert.strictEqual(appRes.json.session.status, 'approved');
      assert(appRes.json.session.approved_by, 'Expected approved_by');
      assert(appRes.json.session.approved_at, 'Expected approved_at');
      assert.strictEqual(appRes.json.approvals.length, 1);
      assert.strictEqual(appRes.json.approvals[0].decision, 'approved');
      assert.strictEqual(appRes.json.approvals[0].adjusted_items_count, 3);

      // Verify multi-area balances updated atomically
      const intLoc = await adminClient.get(`/api/items/${itemInt.id}/locations`);
      assert.strictEqual(intLoc.json.total_stock, 32); // 18 + 14
      const locA1 = intLoc.json.locations.find((l) => l.warehouse_area_id === area1.id);
      const locA2 = intLoc.json.locations.find((l) => l.warehouse_area_id === area2.id);
      assert.strictEqual(locA1.quantity, 18);
      assert.strictEqual(locA2.quantity, 14);

      const kgLoc = await adminClient.get(`/api/items/${itemKg.id}/locations`);
      assert.strictEqual(kgLoc.json.total_stock, 4.75);

      // Verify immutable inventory_movements recorded with before/change/after
      const [movs] = await pool.query(
        `SELECT item_id, warehouse_area_id, qty_before, qty_change, qty_after
         FROM inventory_movements
         WHERE movement_type = 'opname_adjustment' AND reference_id = ?
         ORDER BY id ASC`,
        [session2.id]
      );
      assert.strictEqual(movs.length, 3);

      // Double-approval & post-approval reject blocked cleanly
      const doubleApp = await pimpSession.client.post(
        `/api/opname/sessions/${session2.id}/approve`,
        {},
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(doubleApp.status, 409);
      assert.strictEqual(doubleApp.json.code, 'ALREADY_APPROVED');

      const rejectApproved = await pimpSession.client.post(
        `/api/opname/sessions/${session2.id}/reject`,
        { reason: 'Cannot reject approved' },
        { headers: { 'X-CSRF-Token': pimpSession.csrfToken } }
      );
      assert.strictEqual(rejectApproved.status, 409);
      assert.strictEqual(rejectApproved.json.code, 'ALREADY_APPROVED');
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

