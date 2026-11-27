/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 3.1 PIC OPERATOR & TEAM MEMBERS TEST
 * Verifies:
 * 1. GET /api/stock-opname/eligible-operators returns only active operators
 *    matching warehouse/area scope with strictly minimal safe fields.
 * 2. Operator still cannot access Manage User (GET /api/users -> 403).
 * 3. Inactive operators, Admin, Pimpinan, and out-of-scope operators excluded.
 * 4. Backend validates PIC Operator & Team Members on session creation.
 * 5. Session creation saves PIC + deduplicated Team Members in MySQL and
 *    GET /api/opname/sessions/:id returns them cleanly.
 * =============================================================================
 */

process.env.NODE_ENV = 'test';

const assert = require('assert');
const http = require('http');
const app = require('../server');
const { pool } = require('../config/database');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';

let server;
let baseUrl;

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

async function runTests() {
  let passed = 0;
  let failed = 0;
  const createdSessionIds = [];
  const createdUserIds = [];

  function pass(msg) {
    console.log(`  [PASS] ${msg}`);
    passed += 1;
  }

  function fail(msg, err) {
    console.error(`  [FAIL] ${msg}: ${err.message || err}`);
    failed += 1;
  }

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 3.1 PIC OPERATOR TEST SUITE');
  console.log('=============================================================================\n');

  try {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        console.log(`[Test Server] Listening on ${baseUrl}`);
        resolve();
      });
    });

    // Setup: log in as Admin to create 2 active operators in Gudang Utama + 1 inactive operator + 1 in Gudang Bahan Baku
    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);
    const suffix = String(Date.now()).slice(-6);
    const TEMP_PWD = 'OpPhase31@2026!';

    async function createActivatedOperator(name, username, areaGudang, active = true) {
      const createRes = await makeRequest(
        'POST',
        '/api/users',
        {
          name,
          username,
          email: `${username}@adityacreatives.co.id`,
          role: 'operator',
          area_gudang: areaGudang,
          temporaryPassword: TEMP_PWD,
          confirmPassword: TEMP_PWD
        },
        { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
      );
      assert.strictEqual(createRes.statusCode, 201, `Create user failed: ${JSON.stringify(createRes.data)}`);
      const userId = createRes.data.user.id;
      createdUserIds.push(userId);

      if (!active) {
        await pool.query('UPDATE users SET is_active = 0 WHERE id = ?', [userId]);
        return { id: userId, name, username, area_gudang: areaGudang };
      }

      const firstLogin = await loginAs(username, TEMP_PWD);
      const chg = await makeRequest(
        'POST',
        '/api/auth/change-temporary-password',
        { currentPassword: TEMP_PWD, newPassword: TEMP_PWD + '1', confirmPassword: TEMP_PWD + '1' },
        { Cookie: firstLogin.cookie, 'x-csrf-token': firstLogin.csrfToken }
      );
      assert.strictEqual(chg.statusCode, 200);
      const session = await loginAs(username, TEMP_PWD + '1');
      return { id: userId, name, username, area_gudang: areaGudang, session };
    }

    const op1 = await createActivatedOperator(`Op Utama A ${suffix}`, `op.a.${suffix}`, 'Gudang Utama', true);
    const op2 = await createActivatedOperator(`Op Utama B ${suffix}`, `op.b.${suffix}`, 'Gudang Utama', true);
    const opInactive = await createActivatedOperator(`Op Inactive ${suffix}`, `op.inact.${suffix}`, 'Gudang Utama', false);
    const opOtherWh = await createActivatedOperator(`Op BahanBaku ${suffix}`, `op.bb.${suffix}`, 'Gudang Bahan Baku', true);

    // 1. Auth & RBAC checks: unauthenticated -> 401, Admin -> 403, Operator -> 403 on Manage User
    try {
      const unauthRes = await makeRequest('GET', '/api/stock-opname/eligible-operators?warehouse_id=1');
      assert.strictEqual(unauthRes.statusCode, 401, `Expected 401 when unauthenticated, got ${unauthRes.statusCode}`);

      const adminEligRes = await makeRequest(
        'GET',
        '/api/stock-opname/eligible-operators?warehouse_id=1',
        null,
        { Cookie: adminSession.cookie }
      );
      assert.strictEqual(adminEligRes.statusCode, 403, `Expected 403 for Admin, got ${adminEligRes.statusCode}`);

      const usersRes = await makeRequest('GET', '/api/users', null, { Cookie: op1.session.cookie });
      assert.strictEqual(usersRes.statusCode, 403, `Expected 403 for /api/users, got ${usersRes.statusCode}`);
      pass('Auth & RBAC: 401 unauthenticated, 403 Admin on eligible-operators, 403 Operator on Manage User');
    } catch (e) {
      fail('Auth & Manage User RBAC check', e);
    }

    // 2. GET /api/stock-opname/eligible-operators?warehouse_id=1
    try {
      const eligRes = await makeRequest(
        'GET',
        '/api/stock-opname/eligible-operators?warehouse_id=1',
        null,
        { Cookie: op1.session.cookie }
      );
      assert.strictEqual(eligRes.statusCode, 200);
      assert.strictEqual(eligRes.data.success, true);
      assert.ok(Array.isArray(eligRes.data.operators));

      const ids = eligRes.data.operators.map((o) => o.id);
      assert.ok(ids.includes(op1.id), 'Logged-in operator must be in eligible list');
      assert.ok(ids.includes(op2.id), 'Other active operator in same warehouse must be in eligible list');
      assert.ok(!ids.includes(opInactive.id), 'Inactive operator must NOT be in eligible list');
      assert.ok(!ids.includes(opOtherWh.id), 'Operator from Gudang Bahan Baku must NOT be in Gudang Utama list');

      // Ensure no sensitive fields leaked
      for (const o of eligRes.data.operators) {
        assert.deepStrictEqual(
          Object.keys(o).sort(),
          ['area_gudang', 'id', 'name'],
          `Unexpected fields in eligible operator object: ${Object.keys(o).join(',')}`
        );
      }
      pass('GET /api/stock-opname/eligible-operators returns scoped active operators with minimal safe fields');
    } catch (e) {
      fail('Eligible operators endpoint', e);
    }

    // 3. Backend rejects inactive or out-of-scope PIC / Team Member
    try {
      const badPicRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `Bad PIC Test ${suffix}`,
          warehouse_id: 1,
          pic_operator_id: opInactive.id
        },
        { Cookie: op1.session.cookie, 'x-csrf-token': op1.session.csrfToken }
      );
      assert.strictEqual(badPicRes.statusCode, 400);

      const outScopePicRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `Out Scope PIC Test ${suffix}`,
          warehouse_id: 1,
          pic_operator_id: opOtherWh.id
        },
        { Cookie: op1.session.cookie, 'x-csrf-token': op1.session.csrfToken }
      );
      assert.strictEqual(outScopePicRes.statusCode, 400);

      const badTeamRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `Bad Team Test ${suffix}`,
          warehouse_id: 1,
          pic_operator_id: op1.id,
          team_member_ids: [opOtherWh.id]
        },
        { Cookie: op1.session.cookie, 'x-csrf-token': op1.session.csrfToken }
      );
      assert.strictEqual(badTeamRes.statusCode, 400);
      pass('Backend rejects inactive and out-of-scope PIC / Team Members (400)');
    } catch (e) {
      fail('Backend validation on PIC & Team Members', e);
    }

    // 4. Create session with valid PIC + Team Members (including duplicate & PIC in team_member_ids to verify dedup)
    try {
      const createRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `Phase 3.1 Opname ${suffix}`,
          warehouse_id: 1,
          pic_operator_id: op1.id,
          team_member_ids: [op1.id, op2.id, op2.id],
          opname_date: '2026-11-25'
        },
        { Cookie: op1.session.cookie, 'x-csrf-token': op1.session.csrfToken }
      );
      assert.strictEqual(createRes.statusCode, 201, `Create failed: ${JSON.stringify(createRes.data)}`);
      const sessionId = createRes.data.session.id;
      createdSessionIds.push(sessionId);

      // Verify DB rows
      const [[sRow]] = await pool.query('SELECT pic_operator_id FROM stock_opname_sessions WHERE id = ?', [sessionId]);
      assert.strictEqual(sRow.pic_operator_id, op1.id);

      const [mRows] = await pool.query(
        'SELECT user_id, role_in_team FROM stock_opname_session_members WHERE session_id = ? ORDER BY role_in_team DESC',
        [sessionId]
      );
      assert.strictEqual(mRows.length, 2, `Expected 2 unique members (1 pic, 1 member), got ${mRows.length}`);
      assert.strictEqual(mRows.find((r) => r.role_in_team === 'pic').user_id, op1.id);
      assert.strictEqual(mRows.find((r) => r.role_in_team === 'member').user_id, op2.id);

      // Verify detail endpoint
      const detailRes = await makeRequest(
        'GET',
        `/api/opname/sessions/${sessionId}`,
        null,
        { Cookie: op1.session.cookie }
      );
      assert.strictEqual(detailRes.statusCode, 200);
      assert.strictEqual(detailRes.data.session.pic_operator, op1.name);
      assert.strictEqual(detailRes.data.session.team_members.length, 2);

      pass('Created session stores PIC & deduplicated Team Members in MySQL and detail API returns them');
    } catch (e) {
      fail('Session creation & detail verification', e);
    }
  } finally {
    // Cleanup test sessions and test users
    for (const sid of createdSessionIds) {
      await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_areas WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_members WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sid]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ?', [uid]).catch(() => {});
    }
    if (server) server.close();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 3.1 SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
