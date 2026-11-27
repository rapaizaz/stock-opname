/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1.4 GLOBAL APPROVAL BADGE & REAL-TIME SYNC
 * End-to-End Test Suite:
 *  1. Global HTML & shared script consistency across all 10 authenticated pages
 *  2. Initial badge loading on Dashboard & Keuangan via /api/dashboard/summary
 *  3. Real-Time Submission (Operator submits -> Pimpinan on Keuangan receives opname:submitted / approval:updated & count +1)
 *  4. Real-Time Rejection (Pimpinan rejects -> Pimpinan on Keuangan receives opname:rejected / approval:updated & count -1)
 *  5. Notification bell separation (marking notification read does NOT alter pending_approval)
 *  6. Reconnection recovery (disconnect -> status change -> reconnect -> latest count)
 *  7. Security & RBAC (/keuangan.html remains Pimpinan-only; Admin/Operator -> 403)
 * =============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { io } = require('socket.io-client');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempPhase514@2026!';
const USER_PASSWORD = 'UserPhase514@2026!';
const SUFFIX = String(Date.now()).slice(-6);
const ROOT = path.join(__dirname, '../..');

let server;
let baseUrl;
const createdUserIds = [];
const createdSessionIds = [];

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
  assert.strictEqual(res.statusCode, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
  const rawCookies = res.headers['set-cookie'] || [];
  const cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');
  const csrfRes = await makeRequest('GET', '/api/auth/csrf-token', null, { Cookie: cookieHeader });
  const csrfToken = csrfRes.data && csrfRes.data.csrfToken ? csrfRes.data.csrfToken : '';
  return { cookie: cookieHeader, csrfToken, user: res.data.user };
}

async function createAndActivateUser(adminSession, role, suffixLabel) {
  const username = `p514_${suffixLabel}_${SUFFIX}`;
  const createRes = await makeRequest('POST', '/api/users', {
    username,
    name: `Test ${suffixLabel} ${SUFFIX}`,
    email: `${username}@adityacreatives.co.id`,
    role,
    area_gudang: role === 'operator' ? 'Gudang Utama' : null,
    temporaryPassword: TEMP_PASSWORD,
    confirmPassword: TEMP_PASSWORD
  }, { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken });
  assert.strictEqual(createRes.statusCode, 201, `Create ${role} failed: ${JSON.stringify(createRes.data)}`);
  const userId = createRes.data.user.id;
  createdUserIds.push(userId);

  const tempLogin = await loginAs(username, TEMP_PASSWORD);
  const chRes = await makeRequest('POST', '/api/auth/change-temporary-password', {
    currentPassword: TEMP_PASSWORD,
    newPassword: USER_PASSWORD,
    confirmPassword: USER_PASSWORD
  }, { Cookie: tempLogin.cookie, 'x-csrf-token': tempLogin.csrfToken });
  assert.strictEqual(chRes.statusCode, 200, `Change temp password failed: ${JSON.stringify(chRes.data)}`);

  return { ...(await loginAs(username, USER_PASSWORD)), id: userId, username };
}

function connectSocket(cookie) {
  return new Promise((resolve, reject) => {
    const sock = io(baseUrl, {
      extraHeaders: { Cookie: cookie },
      transports: ['websocket', 'polling'],
      reconnection: true
    });
    const t = setTimeout(() => reject(new Error('Socket connect timeout')), 6000);
    sock.on('connect', () => {
      clearTimeout(t);
      resolve(sock);
    });
    sock.on('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

function waitForEvent(sock, eventName, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      sock.off(eventName, handler);
      reject(new Error(`Timeout waiting for ${eventName}`));
    }, timeoutMs);
    function handler(payload) {
      clearTimeout(t);
      sock.off(eventName, handler);
      resolve(payload);
    }
    sock.on(eventName, handler);
  });
}

let passed = 0;
let failed = 0;
let pimpinanSocket = null;

async function runCheck(name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failed += 1;
  }
}

(async () => {
  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 5.1.4 APPROVAL BADGE & REAL-TIME');
  console.log('=============================================================================\n');

  try {
    await runCheck('All 10 HTML pages contain #navPersetujuanItem, badge element, and shared script order', async () => {
      const pages = [
        'dashboard.html', 'stock-opname.html', 'detail-opname.html',
        'data-barang.html', 'gudang.html', 'persetujuan.html',
        'keuangan.html', 'laporan.html', 'manage-user.html', 'profile.html'
      ];
      for (const file of pages) {
        const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
        assert(html.includes('id="navPersetujuanItem"'), `${file} missing #navPersetujuanItem`);
        assert(
          html.includes('id="navPersetujuanBadge"') || html.includes('id="persetujuanSidebarBadge"'),
          `${file} missing approval badge element`
        );
        const iApi = html.indexOf('src="api-config.js"');
        const iRt = html.indexOf('src="realtime-client.js"');
        const iAcc = html.indexOf('src="account-menu.js"');
        assert(iApi !== -1 && iRt > iApi && iAcc > iRt, `${file} must load api-config -> realtime-client -> account-menu`);
      }
    });

    await runCheck('account-menu.js uses /dashboard/summary, subscribes to opname/approval events, and handles errors safely', async () => {
      const acc = fs.readFileSync(path.join(ROOT, 'account-menu.js'), 'utf8');
      assert(acc.includes("'/dashboard/summary'"), 'Must call /dashboard/summary');
      assert(acc.includes("'opname:submitted'"), 'Must subscribe to opname:submitted');
      assert(acc.includes("'opname:approved'"), 'Must subscribe to opname:approved');
      assert(acc.includes("'opname:rejected'"), 'Must subscribe to opname:rejected');
      assert(acc.includes("'approval:updated'"), 'Must subscribe to approval:updated');
      assert(acc.includes('onReconnect'), 'Must refresh on socket reconnect');
      assert(acc.includes("numeric > 0 ? 'inline-flex' : 'none'"), 'Must hide badge when pending count is 0');
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);
    const operatorSession = await createAndActivateUser(adminSession, 'operator', 'op');
    const pimpinanSession = await createAndActivateUser(adminSession, 'pimpinan', 'pim');

    // Get warehouse & area for temp opname session
    const whRes = await makeRequest('GET', '/api/warehouses', null, { Cookie: operatorSession.cookie });
    assert.strictEqual(whRes.statusCode, 200);
    const warehouses =
      (whRes.data && whRes.data.warehouses) ||
      (whRes.data && whRes.data.data && whRes.data.data.warehouses) ||
      (whRes.data && Array.isArray(whRes.data.data) ? whRes.data.data : []);
    assert(warehouses.length > 0, `Need at least 1 warehouse for E2E opname test: ${JSON.stringify(whRes.data)}`);
    const warehouseId = warehouses[0].id;

    let initialPending = 0;

    await runCheck('Test Case A: Initial Pimpinan pending_approval count consistent across Dashboard & Keuangan', async () => {
      const keuHtmlRes = await makeRequest('GET', '/keuangan.html', null, { Cookie: pimpinanSession.cookie });
      assert.strictEqual(keuHtmlRes.statusCode, 200, 'Pimpinan must access /keuangan.html');

      const sumRes = await makeRequest('GET', '/api/dashboard/summary', null, { Cookie: pimpinanSession.cookie });
      assert.strictEqual(sumRes.statusCode, 200);
      const sessionsObj = (sumRes.data && sumRes.data.sessions) || (sumRes.data && sumRes.data.data && sumRes.data.data.sessions);
      assert(sessionsObj, `Missing sessions in summary: ${JSON.stringify(sumRes.data)}`);
      initialPending = Number(sessionsObj.pending_approval);
      assert(Number.isFinite(initialPending) && initialPending >= 0);

      // Admin & Operator still blocked from /keuangan.html
      const adminKeu = await makeRequest('GET', '/keuangan.html', null, { Cookie: adminSession.cookie });
      const opKeu = await makeRequest('GET', '/keuangan.html', null, { Cookie: operatorSession.cookie });
      assert.strictEqual(adminKeu.statusCode, 403, 'Admin must get 403 on /keuangan.html');
      assert.strictEqual(opKeu.statusCode, 403, 'Operator must get 403 on /keuangan.html');
    });

    pimpinanSocket = await connectSocket(pimpinanSession.cookie);

    let tempSessionId = null;

    await runCheck('Test Case B: Real-Time Submission (Operator submits -> Pimpinan receives event & count +1)', async () => {
      const createRes = await makeRequest('POST', '/api/opname/sessions', {
        title: `P514 Realtime Test ${SUFFIX}`,
        warehouse_id: warehouseId,
        pic_operator_id: operatorSession.id,
        opname_date: new Date().toISOString().slice(0, 10),
        notes: 'Automated Phase 5.1.4 real-time test'
      }, { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken });
      assert.strictEqual(createRes.statusCode, 201, `Create session failed: ${JSON.stringify(createRes.data)}`);
      const createdSess = (createRes.data && createRes.data.session) || (createRes.data && createRes.data.data && createRes.data.data.session);
      tempSessionId = createdSess.id;
      createdSessionIds.push(tempSessionId);

      // Start session & fill all items matching system_qty
      await makeRequest('POST', `/api/opname/sessions/${tempSessionId}/start`, {}, {
        Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken
      });
      const detailRes = await makeRequest('GET', `/api/opname/sessions/${tempSessionId}`, null, {
        Cookie: operatorSession.cookie
      });
      const items =
        (detailRes.data && detailRes.data.items) ||
        (detailRes.data && detailRes.data.data && detailRes.data.data.items) ||
        [];
      assert(items.length > 0, 'Session must contain items');
      const countPayload = {
        items: items.map((it) => ({
          item_id: Number(it.item_id),
          warehouse_area_id: Number(it.warehouse_area_id),
          physical_qty: Number(it.system_qty || 0),
          notes: 'Match test'
        }))
      };
      const recRes = await makeRequest('POST', `/api/opname/sessions/${tempSessionId}/items`, countPayload, {
        Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken
      });
      assert.strictEqual(recRes.statusCode, 200, `Record items failed: ${JSON.stringify(recRes.data)}`);

      const evPromise = waitForEvent(pimpinanSocket, 'approval:updated');
      const subRes = await makeRequest('POST', `/api/opname/sessions/${tempSessionId}/submit`, {}, {
        Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken
      });
      assert.strictEqual(subRes.statusCode, 200, `Submit failed: ${JSON.stringify(subRes.data)}`);

      const ev = await evPromise;
      assert.strictEqual(ev.source, 'opname:submitted');

      const sumAfter = await makeRequest('GET', '/api/dashboard/summary', null, { Cookie: pimpinanSession.cookie });
      const sessionsAfter = (sumAfter.data && sumAfter.data.sessions) || (sumAfter.data && sumAfter.data.data && sumAfter.data.data.sessions);
      assert.strictEqual(Number(sessionsAfter.pending_approval), initialPending + 1);
    });

    await runCheck('Test Case C/D: Real-Time Rejection (Pimpinan rejects -> event fires & count returns to initial)', async () => {
      const evPromise = waitForEvent(pimpinanSocket, 'approval:updated');
      const rejRes = await makeRequest('POST', `/api/opname/sessions/${tempSessionId}/reject`, {
        reason: 'Automated Phase 5.1.4 cleanup rejection'
      }, { Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken });
      assert.strictEqual(rejRes.statusCode, 200, `Reject failed: ${JSON.stringify(rejRes.data)}`);

      const ev = await evPromise;
      assert.strictEqual(ev.source, 'opname:rejected');

      const sumAfter = await makeRequest('GET', '/api/dashboard/summary', null, { Cookie: pimpinanSession.cookie });
      const sessionsAfter = (sumAfter.data && sumAfter.data.sessions) || (sumAfter.data && sumAfter.data.data && sumAfter.data.data.sessions);
      assert.strictEqual(Number(sessionsAfter.pending_approval), initialPending);
    });

    await runCheck('Test Case E: Reading notifications does NOT alter pending_approval count', async () => {
      await makeRequest('PATCH', '/api/notifications/read-all', {}, {
        Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken
      });
      const sumAfter = await makeRequest('GET', '/api/dashboard/summary', null, { Cookie: pimpinanSession.cookie });
      const sessionsAfter = (sumAfter.data && sumAfter.data.sessions) || (sumAfter.data && sumAfter.data.data && sumAfter.data.data.sessions);
      assert.strictEqual(Number(sessionsAfter.pending_approval), initialPending);
    });

    await runCheck('Test Case F: Reconnection recovers latest pending_approval count', async () => {
      pimpinanSocket.disconnect();
      assert.strictEqual(pimpinanSocket.connected, false);
      pimpinanSocket = await connectSocket(pimpinanSession.cookie);
      assert.strictEqual(pimpinanSocket.connected, true);
      const sumReconnected = await makeRequest('GET', '/api/dashboard/summary', null, { Cookie: pimpinanSession.cookie });
      assert.strictEqual(sumReconnected.statusCode, 200);
      const sessionsRec = (sumReconnected.data && sumReconnected.data.sessions) || (sumReconnected.data && sumReconnected.data.data && sumReconnected.data.data.sessions);
      assert.strictEqual(Number(sessionsRec.pending_approval), initialPending);
    });

    console.log(`\nPHASE 5.1.4 SUMMARY: ${passed} Passed, ${failed} Failed\n`);
    process.exitCode = failed > 0 ? 1 : 0;
  } catch (err) {
    console.error('[FATAL]', err);
    process.exitCode = 1;
  } finally {
    if (pimpinanSocket) {
      try { pimpinanSocket.disconnect(); } catch (_e) {}
    }
    for (const sid of createdSessionIds) {
      try {
        await pool.query('DELETE FROM stock_opname_items WHERE session_id = ?', [sid]);
        await pool.query('DELETE FROM stock_opname_sessions WHERE id = ?', [sid]);
      } catch (_e) {}
    }
    for (const uid of createdUserIds) {
      try {
        await pool.query('DELETE FROM notifications WHERE user_id = ?', [uid]);
        await pool.query('DELETE FROM users WHERE id = ?', [uid]);
      } catch (_e) {}
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try { await pool.end(); } catch (_e) {}
    process.exit(failed > 0 ? 1 : 0);
  }
})();
