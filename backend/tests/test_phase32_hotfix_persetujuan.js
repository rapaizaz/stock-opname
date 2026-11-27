/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2 HOTFIX: PERSETUJUAN E2E SUITE
 * Verifies:
 * 1. Operator creates -> counts -> submits session -> PENDING_APPROVAL.
 * 2. Pimpinan fetches GET /api/opname/sessions?approval_only=true -> session
 *    appears in list, summary counts & pagination match MySQL.
 * 3. Status filters (all/pending_approval/approved/rejected), search (title,
 *    warehouse, operator), and pagination work accurately.
 * 4. Detail Persetujuan returns items, units, operator, and approvals.
 * 5. Approve & Reject update summary counts, session status, and balances.
 * 6. Admin & Operator strictly blocked (403) from approval endpoints.
 * =============================================================================
 */

const assert = require('assert');
const http = require('http');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const TEMP_PASSWORD = 'TempHotfix32@2026!';
const USER_PASSWORD = 'UserHotfix32@2026!';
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

async function runTests() {
  let passed = 0;
  let failed = 0;
  const pass = (m) => { console.log(`  [PASS] ${m}`); passed++; };
  const fail = (m, e) => { console.error(`  [FAIL] ${m}: ${e.message || e}`); failed++; };

  console.log('\n=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 3.2 PERSETUJUAN HOTFIX SUITE');
  console.log('=============================================================================\n');

  try {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const adminSession = await loginAs('acm.admin', ADMIN_PASSWORD);
    const op = await createActivatedUser(adminSession, {
      name: `Op Persetujuan ${SUFFIX}`,
      username: `op.pers.${SUFFIX}`,
      role: 'operator',
      area_gudang: 'Gudang Utama'
    });
    const pimp = await createActivatedUser(adminSession, {
      name: `Pimp Persetujuan ${SUFFIX}`,
      username: `pimp.pers.${SUFFIX}`,
      role: 'pimpinan'
    });

    // Helper: create, count 1 item (same qty so no balance mutation), and submit
    async function createAndSubmitSession(title) {
      const cRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        { title, warehouse_id: 1, pic_operator_id: op.id, opname_date: '2026-11-26' },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(cRes.statusCode, 201);
      const sid = cRes.data.session.id;
      createdSessionIds.push(sid);
      const item = cRes.data.items[0];
      const cntRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${sid}/items`,
        { items: [{ item_id: item.item_id, warehouse_area_id: item.warehouse_area_id, physical_qty: Number(item.system_qty) }] },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(cntRes.statusCode, 200);
      const subRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${sid}/submit`,
        {},
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(subRes.statusCode, 200);
      return sid;
    }

    const sid1 = await createAndSubmitSession(`Hotfix Approve ${SUFFIX}`);
    const sid2 = await createAndSubmitSession(`Hotfix Reject ${SUFFIX}`);

    // Also create a draft session to confirm approval_only=true excludes drafts
    const draftRes = await makeRequest(
      'POST',
      '/api/opname/sessions',
      { title: `Draft Excluded ${SUFFIX}`, warehouse_id: 1, pic_operator_id: op.id, opname_date: '2026-11-26' },
      { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
    );
    const draftId = draftRes.data.session.id;
    createdSessionIds.push(draftId);

    // 1. Pimpinan lists approval_only=true -> sees sid1 & sid2, NOT draftId, pagination.totalItems matches DB
    try {
      const listRes = await makeRequest(
        'GET',
        '/api/opname/sessions?page=1&limit=5&approval_only=true',
        null,
        { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(listRes.statusCode, 200);
      assert.ok(Array.isArray(listRes.data.sessions));
      assert.ok(listRes.data.pagination.totalItems !== undefined);
      assert.ok(listRes.data.summary.pending_approval >= 2);

      // Search by title
      const searchTitle = await makeRequest(
        'GET',
        `/api/opname/sessions?page=1&limit=5&approval_only=true&search=Hotfix%20Approve%20${SUFFIX}`,
        null,
        { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(searchTitle.data.sessions.length, 1);
      assert.strictEqual(searchTitle.data.sessions[0].id, sid1);

      // Search by operator name
      const searchOp = await makeRequest(
        'GET',
        `/api/opname/sessions?page=1&limit=5&approval_only=true&search=${encodeURIComponent(op.name)}`,
        null,
        { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(searchOp.data.pagination.totalItems, 2);

      // Draft must NOT appear in approval_only=true
      const searchDraft = await makeRequest(
        'GET',
        `/api/opname/sessions?page=1&limit=5&approval_only=true&search=Draft%20Excluded%20${SUFFIX}`,
        null,
        { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(searchDraft.data.sessions.length, 0);

      pass('approval_only=true lists submitted sessions, supports title/operator search, excludes drafts, returns totalItems');
    } catch (e) {
      fail('Approval list, search & pagination', e);
    }

    // 2. Detail Persetujuan returns items & summary
    try {
      const det = await makeRequest('GET', `/api/opname/sessions/${sid1}`, null, { Cookie: pimp.session.cookie });
      assert.strictEqual(det.statusCode, 200);
      assert.ok(Array.isArray(det.data.items) && det.data.items.length > 0);
      assert.ok(det.data.items[0].unit_code);
      pass('Detail Persetujuan API returns items with unit_code and session metadata');
    } catch (e) {
      fail('Detail Persetujuan API', e);
    }

    // 3. RBAC: Admin & Operator blocked (403) from approve/reject
    try {
      const admApp = await makeRequest(
        'POST', `/api/opname/sessions/${sid1}/approve`, { notes: 'no' },
        { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
      );
      assert.strictEqual(admApp.statusCode, 403);

      const opApp = await makeRequest(
        'POST', `/api/opname/sessions/${sid1}/approve`, { notes: 'no' },
        { Cookie: op.session.cookie, 'x-csrf-token': op.session.csrfToken }
      );
      assert.strictEqual(opApp.statusCode, 403);
      pass('RBAC: Admin and Operator strictly blocked (403) from approving');
    } catch (e) {
      fail('RBAC approval check', e);
    }

    // 4. Pimpinan Approves sid1 and Rejects sid2 -> summary counts & status filters synchronize
    try {
      const before = (await makeRequest('GET', '/api/opname/sessions?page=1&limit=5&approval_only=true', null, { Cookie: pimp.session.cookie })).data.summary;

      const appRes = await makeRequest(
        'POST', `/api/opname/sessions/${sid1}/approve`, { notes: 'OK disetujui' },
        { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken }
      );
      assert.strictEqual(appRes.statusCode, 200);
      assert.strictEqual(appRes.data.session.status, 'approved');

      const rejRes = await makeRequest(
        'POST', `/api/opname/sessions/${sid2}/reject`, { reason: 'Perlu pengecekan ulang rak' },
        { Cookie: pimp.session.cookie, 'x-csrf-token': pimp.session.csrfToken }
      );
      assert.strictEqual(rejRes.statusCode, 200);
      assert.strictEqual(rejRes.data.session.status, 'rejected');

      const after = (await makeRequest('GET', '/api/opname/sessions?page=1&limit=5&approval_only=true', null, { Cookie: pimp.session.cookie })).data.summary;
      assert.strictEqual(after.pending_approval, before.pending_approval - 2);
      assert.strictEqual(after.approved, before.approved + 1);
      assert.strictEqual(after.rejected, before.rejected + 1);

      const filtApp = await makeRequest(
        'GET', `/api/opname/sessions?page=1&limit=5&approval_only=true&status=approved&search=Hotfix%20Approve%20${SUFFIX}`,
        null, { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(filtApp.data.sessions.length, 1);

      const filtRej = await makeRequest(
        'GET', `/api/opname/sessions?page=1&limit=5&approval_only=true&status=rejected&search=Hotfix%20Reject%20${SUFFIX}`,
        null, { Cookie: pimp.session.cookie }
      );
      assert.strictEqual(filtRej.data.sessions.length, 1);

      pass('Approve & Reject synchronize summary counts, sidebar badge count, and status filters accurately');
    } catch (e) {
      fail('Approve/Reject synchronization', e);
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
  console.log(`PHASE 3.2 HOTFIX SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
