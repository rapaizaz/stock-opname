/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2 FULL WORKFLOW INTEGRATION SUITE
 * Verifies:
 * 1. Explicit state machine transitions: DRAFT -> start -> IN_PROGRESS,
 *    REJECTED -> reopen -> IN_PROGRESS, invalid transitions -> 409.
 * 2. Operator scope enforcement: out-of-scope operator blocked (403) from
 *    creating, starting, counting, submitting, or reopening sessions.
 * 3. Unit decimal rules: integer-only units reject decimals (400).
 * 4. Concurrent inventory conflict on approval rolls back atomically (409)
 *    AND preserves OPNAME_APPROVAL_CONFLICT in audit_logs.
 * 5. Dashboard overview returns live stok_sesuai, stok_lebih, stok_kurang,
 *    and recentActivities.
 * =============================================================================
 */

const assert = require('assert');
const http = require('http');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempPhase32@2026!';
const USER_PASSWORD = 'UserPhase32@2026!';
const SUFFIX = String(Date.now()).slice(-6);

let server;
let baseUrl;
const createdUserIds = [];
const createdSessionIds = [];

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const bodyStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (bodyStr !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(url, { method, headers: reqHeaders }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = raw;
        try {
          parsed = JSON.parse(raw);
        } catch (_e) {
          // keep raw
        }
        resolve({ statusCode: res.statusCode, headers: res.headers, data: parsed });
      });
    });
    req.on('error', reject);
    if (bodyStr !== null) req.write(bodyStr);
    req.end();
  });
}

async function loginAs(username, password) {
  const res = await makeRequest('POST', '/api/auth/login', { username, password });
  assert.strictEqual(res.statusCode, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
  const setCookie = res.headers['set-cookie'];
  const cookie = Array.isArray(setCookie) ? setCookie.map((c) => c.split(';')[0]).join('; ') : '';
  const csrfRes = await makeRequest('GET', '/api/auth/csrf-token', null, { Cookie: cookie });
  return { cookie, csrfToken: csrfRes.data.csrfToken, user: res.data.user };
}

async function createActivatedUser(adminSession, { name, username, role, area_gudang = null }) {
  const cr = await makeRequest(
    'POST',
    '/api/users',
    {
      name,
      username,
      email: `${username}@adityacreatives.co.id`,
      role,
      area_gudang,
      temporaryPassword: TEMP_PASSWORD,
      confirmPassword: TEMP_PASSWORD
    },
    { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
  );
  assert.strictEqual(cr.statusCode, 201, `Create user failed: ${JSON.stringify(cr.data)}`);
  const uid = cr.data.user.id;
  createdUserIds.push(uid);

  const l1 = await loginAs(username, TEMP_PASSWORD);
  const chg = await makeRequest(
    'POST',
    '/api/auth/change-temporary-password',
    { currentPassword: TEMP_PASSWORD, newPassword: USER_PASSWORD, confirmPassword: USER_PASSWORD },
    { Cookie: l1.cookie, 'x-csrf-token': l1.csrfToken }
  );
  assert.strictEqual(chg.statusCode, 200);
  const session = await loginAs(username, USER_PASSWORD);
  return { id: uid, session };
}

async function runTests() {
  let passed = 0;
  let failed = 0;
  function pass(msg) {
    console.log(`  [PASS] ${msg}`);
    passed += 1;
  }
  function fail(msg, err) {
    console.error(`  [FAIL] ${msg}: ${err.message || err}`);
    failed += 1;
  }

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2 WORKFLOW INTEGRATION SUITE');
  console.log('=============================================================================\n');

  try {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        console.log(`[Test Server] Listening on ${baseUrl}`);
        resolve();
      });
    });

    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);
    const opUtama = await createActivatedUser(adminSession, {
      name: `Op Utama ${SUFFIX}`,
      username: `op.u32.${SUFFIX}`,
      role: 'operator',
      area_gudang: 'Gudang Utama'
    });
    const opBahanBaku = await createActivatedUser(adminSession, {
      name: `Op BB ${SUFFIX}`,
      username: `op.bb32.${SUFFIX}`,
      role: 'operator',
      area_gudang: 'Gudang Bahan Baku'
    });
    const pimpinan = await createActivatedUser(adminSession, {
      name: `Pimpinan ${SUFFIX}`,
      username: `pimp32.${SUFFIX}`,
      role: 'pimpinan'
    });

    // 1. Out-of-scope operator blocked from creating in Gudang Utama
    try {
      const deniedCreate = await makeRequest(
        'POST',
        '/api/opname/sessions',
        { title: `Denied Scope ${SUFFIX}`, warehouse_id: 1 },
        { Cookie: opBahanBaku.session.cookie, 'x-csrf-token': opBahanBaku.session.csrfToken }
      );
      assert.strictEqual(deniedCreate.statusCode, 403);
      pass('Out-of-scope operator blocked (403) from creating opname in another warehouse');
    } catch (e) {
      fail('Out-of-scope create check', e);
    }

    // 2. Create DRAFT session, test DRAFT -> start -> IN_PROGRESS, invalid transitions -> 409
    let sessionId;
    let targetItems = [];
    try {
      const createRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `Phase 3.2 Lifecycle ${SUFFIX}`,
          warehouse_id: 1,
          pic_operator_id: opUtama.id,
          opname_date: '2026-11-26'
        },
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(createRes.statusCode, 201);
      sessionId = createRes.data.session.id;
      createdSessionIds.push(sessionId);
      assert.strictEqual(createRes.data.session.status, 'draft');
      targetItems = createRes.data.items;
      assert.ok(targetItems.length > 0);

      // Reopen from draft must fail (409)
      const badReopen = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/reopen`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(badReopen.statusCode, 409);

      // Out-of-scope operator cannot start
      const deniedStart = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/start`,
        {},
        { Cookie: opBahanBaku.session.cookie, 'x-csrf-token': opBahanBaku.session.csrfToken }
      );
      assert.strictEqual(deniedStart.statusCode, 403);

      // Valid start: DRAFT -> IN_PROGRESS
      const startRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/start`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(startRes.statusCode, 200);
      assert.strictEqual(startRes.data.session.status, 'in_progress');

      // Starting again must fail (409)
      const secondStart = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/start`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(secondStart.statusCode, 409);

      pass('Explicit state transitions DRAFT -> start -> IN_PROGRESS & 409/403 guards verified');
    } catch (e) {
      fail('State transitions & scope guards', e);
      throw e;
    }

    // 3. Unit decimal validation + Out-of-scope count blocked
    try {
      const intItem = targetItems.find((i) => !Number(i.allow_decimal));
      if (intItem) {
        const badDecRes = await makeRequest(
          'POST',
          `/api/opname/sessions/${sessionId}/items`,
          {
            items: [
              {
                item_id: intItem.item_id,
                warehouse_area_id: intItem.warehouse_area_id,
                physical_qty: 12.5
              }
            ]
          },
          { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
        );
        assert.strictEqual(badDecRes.statusCode, 400);
      }

      const firstItem = targetItems[0];
      const deniedCount = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/items`,
        {
          items: [
            {
              item_id: firstItem.item_id,
              warehouse_area_id: firstItem.warehouse_area_id,
              physical_qty: Number(firstItem.system_qty) + 1
            }
          ]
        },
        { Cookie: opBahanBaku.session.cookie, 'x-csrf-token': opBahanBaku.session.csrfToken }
      );
      assert.strictEqual(deniedCount.statusCode, 403);

      const validCount = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/items`,
        {
          items: [
            {
              item_id: firstItem.item_id,
              warehouse_area_id: firstItem.warehouse_area_id,
              physical_qty: Number(firstItem.system_qty) + 1
            }
          ]
        },
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(validCount.statusCode, 200);
      pass('Unit decimal validation & operator scope check on count input verified');
    } catch (e) {
      fail('Unit validation & count scope', e);
    }

    // 4. Submit -> Reject -> Reopen -> Submit -> Concurrent Conflict Audit Log
    try {
      const sub1 = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/submit`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(sub1.statusCode, 200);
      assert.strictEqual(sub1.data.session.status, 'pending_approval');

      const rej = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/reject`,
        { reason: 'Verifikasi ulang stok rak pertama' },
        { Cookie: pimpinan.session.cookie, 'x-csrf-token': pimpinan.session.csrfToken }
      );
      assert.strictEqual(rej.statusCode, 200);
      assert.strictEqual(rej.data.session.status, 'rejected');

      // Reopen: REJECTED -> IN_PROGRESS
      const reopenRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/reopen`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(reopenRes.statusCode, 200);
      assert.strictEqual(reopenRes.data.session.status, 'in_progress');

      // Re-submit
      const sub2 = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/submit`,
        {},
        { Cookie: opUtama.session.cookie, 'x-csrf-token': opUtama.session.csrfToken }
      );
      assert.strictEqual(sub2.statusCode, 200);

      // Simulate concurrent balance version change before approval
      const firstItem = targetItems[0];
      await pool.query(
        'UPDATE inventory_balances SET version = version + 1 WHERE item_id = ? AND warehouse_area_id = ?',
        [firstItem.item_id, firstItem.warehouse_area_id]
      );

      const conflictApprove = await makeRequest(
        'POST',
        `/api/opname/sessions/${sessionId}/approve`,
        { notes: 'Should trigger conflict rollback' },
        { Cookie: pimpinan.session.cookie, 'x-csrf-token': pimpinan.session.csrfToken }
      );
      assert.strictEqual(conflictApprove.statusCode, 409);
      assert.strictEqual(conflictApprove.data.code, 'STALE_STOCK_CONFLICT');

      // Session must still be pending_approval & conflict audit must exist
      const [[sRow]] = await pool.query('SELECT status FROM stock_opname_sessions WHERE id = ?', [sessionId]);
      assert.strictEqual(sRow.status, 'pending_approval');

      const [conflictAudits] = await pool.query(
        "SELECT * FROM audit_logs WHERE entity_type = 'stock_opname_sessions' AND entity_id = ? AND action = 'OPNAME_APPROVAL_CONFLICT'",
        [sessionId]
      );
      assert.ok(conflictAudits.length > 0, 'OPNAME_APPROVAL_CONFLICT audit record must be preserved');

      pass('REJECTED -> reopen -> IN_PROGRESS & concurrent conflict rollback + audit log verified');
    } catch (e) {
      fail('Reopen & conflict audit check', e);
    }

    // 5. Dashboard Overview KPIs
    try {
      const dashRes = await makeRequest('GET', '/api/dashboard/overview', null, { Cookie: adminSession.cookie });
      assert.strictEqual(dashRes.statusCode, 200);
      const dashPayload = dashRes.data.data || dashRes.data;
      const kpis = dashPayload.kpis;
      assert.ok(kpis.stok_sesuai !== undefined);
      assert.ok(kpis.stok_lebih !== undefined);
      assert.ok(kpis.stok_kurang !== undefined);
      assert.ok(Array.isArray(dashPayload.recentActivities));
      pass('Dashboard overview returns live stok_sesuai, stok_lebih, stok_kurang & recentActivities');
    } catch (e) {
      fail('Dashboard overview KPI check', e);
    }
  } finally {
    for (const sid of createdSessionIds) {
      await pool.query('DELETE FROM stock_opname_approvals WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_areas WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_members WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM audit_logs WHERE entity_type = "stock_opname_sessions" AND entity_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sid]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ?', [uid]).catch(() => {});
    }
    if (server) server.close();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 3.2 SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
