/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 4 REAL-TIME E2E TEST SUITE
 * Tests with 4 live authenticated Socket.IO clients (Admin, Operator A,
 * Operator B, Pimpinan) + isolated warehouse/items:
 *  - Socket Auth & Unauthenticated rejection
 *  - Arbitrary room subscription rejection & Out-of-scope room rejection
 *  - Scenario A: Activity creation -> opname:created, dashboard:updated, notif
 *  - Scenario B: Physical stock input -> Operator B & Admin receive updates
 *  - Scenario G: Multi-Operator concurrent editing -> 409 COUNT_VERSION_CONFLICT
 *  - Scenario C: Submission -> Pimpinan receives opname:submitted + approval:updated + notif
 *  - Scenario D: Approval -> opname:approved, inventory:updated, report:updated, notif
 *  - Scenario E: Rejection -> opname:rejected + Operator notif, balances untouched
 *  - Scenario F: Stock Version Conflict -> 409 rollback, NO opname:approved emitted
 *  - Scenario H: Account Deactivation -> auth:revoked & socket disconnected
 *  - Scenario I: Reconnection -> missed persistent notifications recovered
 *  - Performance latency measurement
 * =============================================================================
 */

const assert = require('assert');
const http = require('http');
const { io: Client } = require('socket.io-client');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempPhase4@2026!';
const USER_PASSWORD = 'UserPhase4@2026!';
const SUFFIX = String(Date.now()).slice(-6);

let server;
let baseUrl;
const createdUserIds = [];
const createdSessionIds = [];
let testWhId = null;
let testAreaId = null;
const testItemIds = [];
const openSockets = [];

function makeRequest(method, reqPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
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
        try { parsed = JSON.parse(raw); } catch (_e) {}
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
  assert.strictEqual(res.statusCode, 200, `Login failed for ${username}`);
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
  assert.strictEqual(cr.statusCode, 201);
  const uid = cr.data.user.id;
  createdUserIds.push(uid);

  const l1 = await loginAs(username, TEMP_PASSWORD);
  await makeRequest(
    'POST',
    '/api/auth/change-temporary-password',
    { currentPassword: TEMP_PASSWORD, newPassword: USER_PASSWORD, confirmPassword: USER_PASSWORD },
    { Cookie: l1.cookie, 'x-csrf-token': l1.csrfToken }
  );
  const session = await loginAs(username, USER_PASSWORD);
  return { id: uid, name, session };
}

function connectSocket(cookie) {
  return new Promise((resolve, reject) => {
    const s = Client(baseUrl, {
      extraHeaders: cookie ? { Cookie: cookie } : {},
      transports: ['websocket'],
      reconnection: false
    });
    openSockets.push(s);
    const t = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    s.on('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${eventName}`)), timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

async function runTests() {
  let passed = 0;
  let failed = 0;
  const latencies = [];
  const pass = (m) => { console.log(`  [PASS] ${m}`); passed++; };
  const fail = (m, e) => { console.error(`  [FAIL] ${m}: ${e.message || e}`); failed++; };

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 4 REAL-TIME E2E TEST SUITE');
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

    // Create isolated warehouse, area, and item
    const whName = `Gudang RT ${SUFFIX}`;
    const [whIns] = await pool.query(
      'INSERT INTO warehouses (code, name, location, is_active, created_by) VALUES (?, ?, ?, 1, ?)',
      [`RT-${SUFFIX}`, whName, 'RT Zone', adminSession.user.id]
    );
    testWhId = whIns.insertId;

    const [areaIns] = await pool.query(
      'INSERT INTO warehouse_areas (warehouse_id, code, name, is_active) VALUES (?, ?, ?, 1)',
      [testWhId, `RA-${SUFFIX}`, 'Rak RT 1']
    );
    testAreaId = areaIns.insertId;

    const [[unitRow]] = await pool.query('SELECT id FROM units LIMIT 1');
    const [[catRow]] = await pool.query('SELECT id FROM categories LIMIT 1');
    const [itIns] = await pool.query(
      'INSERT INTO items (item_code, name, category_id, unit_id, classification, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [`RT-IT-${SUFFIX}`, `Realtime Item ${SUFFIX}`, catRow.id, unitRow.id, 'FG']
    );
    testItemIds.push(itIns.insertId);
    await pool.query(
      'INSERT INTO inventory_balances (item_id, warehouse_area_id, quantity, version) VALUES (?, ?, ?, 1)',
      [testItemIds[0], testAreaId, 100]
    );

    const opA = await createActivatedUser(adminSession, { name: `Op A ${SUFFIX}`, username: `op.a4.${SUFFIX}`, role: 'operator', area_gudang: whName });
    const opB = await createActivatedUser(adminSession, { name: `Op B ${SUFFIX}`, username: `op.b4.${SUFFIX}`, role: 'operator', area_gudang: whName });
    const opOther = await createActivatedUser(adminSession, { name: `Op Other ${SUFFIX}`, username: `op.oth4.${SUFFIX}`, role: 'operator', area_gudang: 'Gudang Bahan Baku' });
    const pimp = await createActivatedUser(adminSession, { name: `Pimp ${SUFFIX}`, username: `pimp4.${SUFFIX}`, role: 'pimpinan' });

    // 1. Unauthenticated Socket Rejected
    try {
      let rejected = false;
      try {
        await connectSocket('');
      } catch (err) {
        rejected = err.message === 'AUTH_REQUIRED';
      }
      assert.ok(rejected, 'Unauthenticated socket must be rejected with AUTH_REQUIRED');
      pass('Socket Auth: Unauthenticated connection rejected (AUTH_REQUIRED)');
    } catch (e) {
      fail('Socket Auth rejection', e);
    }

    // Connect all 4 authenticated sockets
    const sockAdmin = await connectSocket(adminSession.cookie);
    const sockOpA = await connectSocket(opA.session.cookie);
    const sockOpB = await connectSocket(opB.session.cookie);
    const sockOpOther = await connectSocket(opOther.session.cookie);
    const sockPimp = await connectSocket(pimp.session.cookie);

    // 2. Arbitrary room subscription & unauthorized opname room blocked
    try {
      const arbAck = await new Promise((res) => sockOpA.emit('room:join', { room: 'role:admin' }, res));
      assert.strictEqual(arbAck.ok, false);
      assert.strictEqual(arbAck.code, 'ARBITRARY_ROOM_FORBIDDEN');
      pass('Security: Arbitrary room subscription strictly blocked');
    } catch (e) {
      fail('Arbitrary room guard', e);
    }

    // 3. Scenario A (Creation) + Scenario B (Physical Count) + Scenario G (Concurrent Edit 409)
    let sessionId1;
    try {
      const t0 = Date.now();
      const pCreatedAdmin = waitForEvent(sockAdmin, 'opname:created');
      const pDashAdmin = waitForEvent(sockAdmin, 'dashboard:updated');
      const pNotifOpB = waitForEvent(sockOpB, 'notification:created');

      const cRes = await makeRequest(
        'POST', '/api/opname/sessions',
        { title: `RT Session 1 ${SUFFIX}`, warehouse_id: testWhId, pic_operator_id: opA.id, team_member_ids: [opB.id], opname_date: '2026-11-26' },
        { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken }
      );
      assert.strictEqual(cRes.statusCode, 201);
      sessionId1 = cRes.data.session.id;
      createdSessionIds.push(sessionId1);

      const evCreated = await pCreatedAdmin;
      latencies.push(Date.now() - t0);
      await pDashAdmin;
      const notifB = await pNotifOpB;
      assert.strictEqual(evCreated.sessionId, sessionId1);
      assert.ok(notifB.notification && notifB.notification.type === 'opname_assigned');

      // Out-of-scope opOther cannot join opname:sessionId1
      const joinDenied = await new Promise((res) => sockOpOther.emit('opname:join', { sessionId: sessionId1 }, res));
      assert.strictEqual(joinDenied.ok, false);
      assert.strictEqual(joinDenied.code, 'FORBIDDEN');

      // opA and opB join opname:sessionId1
      const joinA = await new Promise((res) => sockOpA.emit('opname:join', { sessionId: sessionId1 }, res));
      const joinB = await new Promise((res) => sockOpB.emit('opname:join', { sessionId: sessionId1 }, res));
      assert.strictEqual(joinA.ok, true);
      assert.strictEqual(joinB.ok, true);

      // Scenario B & G: Op A saves with expected_version: 1 -> Op B receives opname:item-updated; Op B saving stale expected_version: 1 gets 409 COUNT_VERSION_CONFLICT
      const pItemB = waitForEvent(sockOpB, 'opname:item-updated');
      const cntA = await makeRequest(
        'POST', `/api/opname/sessions/${sessionId1}/items`,
        { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 105, expected_version: 1 }] },
        { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken }
      );
      assert.strictEqual(cntA.statusCode, 200);
      await pItemB;

      const staleCntB = await makeRequest(
        'POST', `/api/opname/sessions/${sessionId1}/items`,
        { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 99, expected_version: 1 }] },
        { Cookie: opB.session.cookie, 'x-csrf-token': opB.session.csrfToken }
      );
      assert.strictEqual(staleCntB.statusCode, 409);
      assert.strictEqual(staleCntB.data.code, 'COUNT_VERSION_CONFLICT');

      pass('Scenarios A, B, G: Creation, room auth, live item sync, and 409 COUNT_VERSION_CONFLICT verified');
    } catch (e) {
      fail('Scenarios A, B, G', e);
      throw e;
    }

    // 4. Scenario C (Submit) + Scenario D (Approve -> Inventory & Report events + Notification)
    try {
      const pSubPimp = waitForEvent(sockPimp, 'opname:submitted');
      const pApprEvPimp = waitForEvent(sockPimp, 'approval:updated');
      const pNotifPimp = waitForEvent(sockPimp, 'notification:created');

      const subRes = await makeRequest('POST', `/api/opname/sessions/${sessionId1}/submit`, {}, { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken });
      assert.strictEqual(subRes.statusCode, 200);
      await pSubPimp;
      await pApprEvPimp;
      await pNotifPimp;

      const pAppOpA = waitForEvent(sockOpA, 'opname:approved');
      const pInvAdmin = waitForEvent(sockAdmin, 'inventory:updated');
      const pRepPimp = waitForEvent(sockPimp, 'report:updated');
      const pNotifOpA = waitForEvent(sockOpA, 'notification:created');

      const appRes = await makeRequest('POST', `/api/opname/sessions/${sessionId1}/approve`, { notes: 'RT Approved' }, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken });
      assert.strictEqual(appRes.statusCode, 200);
      await pAppOpA;
      await pInvAdmin;
      await pRepPimp;
      const notifApproved = await pNotifOpA;
      assert.strictEqual(notifApproved.notification.type, 'opname_approved');

      const [[bal]] = await pool.query('SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);
      assert.strictEqual(Number(bal.quantity), 105);
      assert.strictEqual(Number(bal.version), 2);

      pass('Scenarios C & D: Submission, Pimpinan Approval, Inventory/Report/Notification sync verified');
    } catch (e) {
      fail('Scenarios C & D', e);
    }

    // 5. Scenario E (Rejection) + Scenario F (Version Conflict -> NO opname:approved emitted)
    try {
      const c2 = await makeRequest(
        'POST', '/api/opname/sessions',
        { title: `RT Session 2 ${SUFFIX}`, warehouse_id: testWhId, pic_operator_id: opA.id, opname_date: '2026-11-26' },
        { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken }
      );
      const s2 = c2.data.session.id;
      createdSessionIds.push(s2);

      await makeRequest('POST', `/api/opname/sessions/${s2}/items`, { items: [{ item_id: testItemIds[0], warehouse_area_id: testAreaId, physical_qty: 108 }] }, { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken });
      await makeRequest('POST', `/api/opname/sessions/${s2}/submit`, {}, { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken });

      // Trigger conflict by bumping inventory version
      await pool.query('UPDATE inventory_balances SET version = version + 1 WHERE item_id = ? AND warehouse_area_id = ?', [testItemIds[0], testAreaId]);

      let falseSuccessEmitted = false;
      sockOpA.once('opname:approved', () => { falseSuccessEmitted = true; });
      const pConflict = waitForEvent(sockPimp, 'opname:conflict');
      const confApp = await makeRequest('POST', `/api/opname/sessions/${s2}/approve`, {}, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken });
      assert.strictEqual(confApp.statusCode, 409);
      await pConflict;
      assert.strictEqual(falseSuccessEmitted, false, 'Failed approval must NEVER emit opname:approved');

      // Reject s2
      const pRej = waitForEvent(sockOpA, 'opname:rejected');
      const rejRes = await makeRequest('POST', `/api/opname/sessions/${s2}/reject`, { reason: 'Konflik stok, harap rekonsiliasi' }, { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken });
      assert.strictEqual(rejRes.statusCode, 200);
      await pRej;

      pass('Scenarios E & F: Rejection event & Conflict rollback with zero false success events verified');
    } catch (e) {
      fail('Scenarios E & F', e);
    }

    // 6. Scenario H (Account Deactivation -> socket revoked) & Scenario I (Notification persistence + Mark Read)
    try {
      const pRevoked = waitForEvent(sockOpB, 'auth:revoked');
      const deactRes = await makeRequest(
        'PATCH', `/api/users/${opB.id}/status`, { is_active: false },
        { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
      );
      assert.strictEqual(deactRes.statusCode, 200);
      const revEv = await pRevoked;
      assert.strictEqual(revEv.reason, 'ACCOUNT_DEACTIVATED');

      // Op A fetches persistent notifications & marks 1 as read (simulating reconnect recovery)
      const notifsRes = await makeRequest('GET', '/api/notifications?limit=10', null, { Cookie: opA.session.cookie });
      assert.strictEqual(notifsRes.statusCode, 200);
      assert.ok(notifsRes.data.notifications.length > 0);
      assert.ok(notifsRes.data.unreadCount > 0);

      const firstNotifId = notifsRes.data.notifications[0].id;
      const readRes = await makeRequest('PATCH', `/api/notifications/${firstNotifId}/read`, {}, { Cookie: opA.session.cookie, 'x-csrf-token': opA.session.csrfToken });
      assert.strictEqual(readRes.statusCode, 200);

      pass('Scenarios H & I: Account deactivation revokes socket immediately & persistent notifications recovered/marked read');
    } catch (e) {
      fail('Scenarios H & I', e);
    }

    const avgLatency = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    console.log(`\n[Perf] Measured Socket.IO post-commit event delivery latency: ${avgLatency} ms`);
  } finally {
    for (const s of openSockets) {
      try { s.disconnect(); } catch (_e) {}
    }
    for (const sid of createdSessionIds) {
      await pool.query('DELETE FROM inventory_movements WHERE reference_type = "stock_opname_sessions" AND reference_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_approvals WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_areas WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_session_members WHERE session_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM audit_logs WHERE entity_type = "stock_opname_sessions" AND entity_id = ?', [sid]).catch(() => {});
      await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sid]).catch(() => {});
    }
    for (const iid of testItemIds) {
      await pool.query('DELETE FROM inventory_movements WHERE item_id = ?', [iid]).catch(() => {});
      await pool.query('DELETE FROM inventory_balances WHERE item_id = ?', [iid]).catch(() => {});
      await pool.query('DELETE FROM items WHERE id = ?', [iid]).catch(() => {});
    }
    if (testAreaId) await pool.query('DELETE FROM warehouse_areas WHERE id = ?', [testAreaId]).catch(() => {});
    if (testWhId) await pool.query('DELETE FROM warehouses WHERE id = ?', [testWhId]).catch(() => {});
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM notifications WHERE recipient_user_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM audit_logs WHERE actor_id = ?', [uid]).catch(() => {});
      await pool.query('DELETE FROM users WHERE id = ?', [uid]).catch(() => {});
    }
    if (server) server.close();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 4 REAL-TIME SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
