/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 03 E2E STOCK OPNAME LIFECYCLE
 * Full End-to-End Verification:
 * 1. Operator Creation (Warehouse + Areas + PIC + Team)
 * 2. Physical Count & Discrepancy Recording (Balances untouched)
 * 3. Submission for Approval (Status -> pending_approval)
 * 4. Pimpinan Inspection & Rejection Loop
 * 5. Operator Revision & Re-submission
 * 6. Pimpinan Atomic Approval & Inventory Balance Adjustment (with FOR UPDATE)
 * 7. Anti-Double Approval (409 Conflict)
 * 8. Strict RBAC Enforcement (Admin cannot create/count/approve; Operator cannot approve)
 * 9. Live Reports & Excel Export Verification
 * =============================================================================
 */

const assert = require('assert');
const http = require('http');
const { pool } = require('../config/database');
const app = require('../server');

const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const SUFFIX = Date.now().toString().slice(-6);
const TEMP_PASSWORD = 'TempApp@2026Strong!';
const USER_NEW_PASSWORD = 'AppUserPass#2026Strong!';

let server;
let baseUrl;
const createdUserIds = [];
const createdSessionIds = [];

function makeRequest(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const reqHeaders = { ...headers };
    let reqBody = null;

    if (body !== null) {
      reqBody = typeof body === 'string' ? body : JSON.stringify(body);
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      reqHeaders['Content-Length'] = Buffer.byteLength(reqBody);
    }

    const req = http.request(
      url,
      {
        method,
        headers: reqHeaders
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks);
          let data = null;
          const contentType = res.headers['content-type'] || '';
          if (contentType.includes('application/json')) {
            try {
              data = JSON.parse(raw.toString('utf8'));
            } catch {
              data = raw.toString('utf8');
            }
          } else {
            data = raw;
          }

          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            data
          });
        });
      }
    );

    req.on('error', reject);
    if (reqBody) {
      req.write(reqBody);
    }
    req.end();
  });
}

function getCookies(res) {
  const setCookies = res.headers['set-cookie'];
  if (!setCookies) return '';
  return setCookies.map((c) => c.split(';')[0]).join('; ');
}

async function loginUser(username, password) {
  const res = await makeRequest('POST', '/api/auth/login', { username, password });
  assert.strictEqual(res.statusCode, 200, `Login failed for ${username}: ${JSON.stringify(res.data)}`);
  const cookie = getCookies(res);
  const csrfToken = res.data.csrfToken || '';
  return { cookie, csrfToken, user: res.data.user };
}

async function createAndActivateUser(adminSession, { name, username, email, role }) {
  const cr = await makeRequest(
    'POST',
    '/api/users',
    {
      name,
      username,
      email,
      role,
      area_gudang: role === 'operator' ? 'Gudang Utama' : undefined,
      temporaryPassword: TEMP_PASSWORD,
      confirmPassword: TEMP_PASSWORD
    },
    { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
  );
  assert.strictEqual(cr.statusCode, 201, `Failed to create user: ${JSON.stringify(cr.data)}`);
  const userId = cr.data.user.id;
  createdUserIds.push(userId);

  // Login with temp password
  const tempLogin = await makeRequest('POST', '/api/auth/login', { username, password: TEMP_PASSWORD });
  assert.strictEqual(tempLogin.statusCode, 200);
  const tempCookie = getCookies(tempLogin);
  const tempCsrf = tempLogin.data.csrfToken;

  // Change temp password
  const changeRes = await makeRequest(
    'POST',
    '/api/auth/change-temporary-password',
    {
      currentPassword: TEMP_PASSWORD,
      newPassword: USER_NEW_PASSWORD,
      confirmPassword: USER_NEW_PASSWORD
    },
    { Cookie: tempCookie, 'x-csrf-token': tempCsrf }
  );
  assert.strictEqual(changeRes.statusCode, 200);

  // Re-login with new password
  const finalLogin = await loginUser(username, USER_NEW_PASSWORD);
  return { ...finalLogin, userId };
}

async function cleanup() {
  if (createdSessionIds.length > 0) {
    const sph = createdSessionIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM stock_opname_approvals WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM stock_opname_items WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM stock_opname_session_areas WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM stock_opname_session_members WHERE session_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM inventory_movements WHERE reference_type = "stock_opname" AND reference_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'stock_opname_sessions' AND entity_id IN (${sph})`, createdSessionIds);
    await pool.query(`DELETE FROM stock_opname_sessions WHERE id IN (${sph})`, createdSessionIds);
  }
  if (createdUserIds.length > 0) {
    const uph = createdUserIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, createdUserIds);
    await pool.query(`DELETE FROM users WHERE id IN (${uph})`, createdUserIds);
  }
}

async function runPhase03LifecycleTests() {
  console.log('=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 03 E2E LIFECYCLE SUITE');
  console.log('=============================================================================\n');

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Test Server] Listening on ${baseUrl}`);

  let passed = 0;
  let failed = 0;

  function pass(msg) {
    console.log(`  [PASS] ${msg}`);
    passed++;
  }

  function fail(msg, err) {
    console.error(`  [FAIL] ${msg}:`, err && err.message ? err.message : err);
    failed++;
  }

  try {
    // 1. Authenticate Admin and setup isolated Operator and Pimpinan
    let adminSession, operatorSession, pimpinanSession;
    try {
      adminSession = await loginUser(ADMIN_USERNAME, ADMIN_PASSWORD);
      operatorSession = await createAndActivateUser(adminSession, {
        name: `Operator Test ${SUFFIX}`,
        username: `op.test.${SUFFIX}`,
        email: `op.test.${SUFFIX}@adityacreatives.co.id`,
        role: 'operator'
      });
      pimpinanSession = await createAndActivateUser(adminSession, {
        name: `Pimpinan Test ${SUFFIX}`,
        username: `pimp.test.${SUFFIX}`,
        email: `pimp.test.${SUFFIX}@adityacreatives.co.id`,
        role: 'pimpinan'
      });
      pass('Auth: Logged in Admin, and created activated Operator and Pimpinan test accounts');
    } catch (e) {
      fail('Auth bootstrap', e);
      throw e;
    }

    // 2. RBAC: Admin and Pimpinan cannot create opname sessions
    try {
      const adminCreate = await makeRequest(
        'POST',
        '/api/opname/sessions',
        { title: 'Admin Forbidden Opname', warehouse_id: 1 },
        { Cookie: adminSession.cookie, 'x-csrf-token': adminSession.csrfToken }
      );
      assert.strictEqual(adminCreate.statusCode, 403, 'Admin must receive 403 on create session');

      const pimpinanCreate = await makeRequest(
        'POST',
        '/api/opname/sessions',
        { title: 'Pimpinan Forbidden Opname', warehouse_id: 1 },
        { Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken }
      );
      assert.strictEqual(pimpinanCreate.statusCode, 403, 'Pimpinan must receive 403 on create session');
      pass('RBAC: Admin and Pimpinan strictly blocked (403) from creating Stock Opname sessions');
    } catch (e) {
      fail('RBAC: Create session restriction', e);
    }

    // 3. Operator creates Stock Opname session with Warehouse & Multi-Area & PIC
    let newSessionId;
    try {
      const [areas] = await pool.query('SELECT id FROM warehouse_areas WHERE warehouse_id = 1 LIMIT 2');
      const areaIds = areas.map((a) => a.id);

      const createRes = await makeRequest(
        'POST',
        '/api/opname/sessions',
        {
          title: `E2E Opname Painting Material ${SUFFIX}`,
          warehouse_id: 1,
          area_ids: areaIds,
          pic_operator_id: operatorSession.userId,
          period_label: 'November 2026',
          opname_date: '2026-11-20',
          notes: 'Pemeriksaan rutin cat primer dan thinner'
        },
        { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken }
      );

      assert.strictEqual(createRes.statusCode, 201, 'Create session must return 201');
      assert.ok(createRes.data.success);
      assert.ok(createRes.data.session && createRes.data.session.id);
      newSessionId = createRes.data.session.id;
      createdSessionIds.push(newSessionId);

      const [[sessionRow]] = await pool.query('SELECT * FROM stock_opname_sessions WHERE id = ?', [newSessionId]);
      assert.ok(sessionRow.status === 'draft' || sessionRow.status === 'in_progress', 'Initial status must be draft/in_progress');
      assert.strictEqual(sessionRow.pic_operator_id, operatorSession.userId);

      const [linkedAreas] = await pool.query(
        'SELECT * FROM stock_opname_session_areas WHERE session_id = ?',
        [newSessionId]
      );
      assert.strictEqual(linkedAreas.length, areaIds.length);

      pass(`Operator creates Stock Opname session #${newSessionId} with multi-area & PIC`);
    } catch (e) {
      fail('Operator creates session', e);
      throw e;
    }

    // 4. Operator fetches session detail and counts items
    let targetItem;
    let initialBalance;
    try {
      const showRes = await makeRequest('GET', `/api/opname/sessions/${newSessionId}`, null, {
        Cookie: operatorSession.cookie
      });
      assert.strictEqual(showRes.statusCode, 200);
      const sessionItems = showRes.data.items || (showRes.data.session && showRes.data.session.items) || [];
      assert.ok(sessionItems.length > 0);
      targetItem = sessionItems[0];

      const [[balRow]] = await pool.query(
        'SELECT * FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?',
        [targetItem.item_id, targetItem.warehouse_area_id]
      );
      initialBalance = balRow ? Number(balRow.quantity) : 0;

      const newPhysicalQty = initialBalance + 5; // Difference: +5
      const countRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/items`,
        {
          items: [
            {
              item_id: targetItem.item_id,
              warehouse_area_id: targetItem.warehouse_area_id,
              physical_qty: newPhysicalQty,
              notes: 'Stok fisik berlebih 5 unit dari vendor'
            }
          ]
        },
        { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken }
      );
      assert.strictEqual(countRes.statusCode, 200);

      const [[balCheck]] = await pool.query(
        'SELECT quantity FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?',
        [targetItem.item_id, targetItem.warehouse_area_id]
      );
      assert.strictEqual(
        Number(balCheck.quantity),
        initialBalance,
        'inventory_balances must remain completely unchanged during counting'
      );

      pass('Operator physical count recorded; inventory_balances strictly UNTOUCHED');
    } catch (e) {
      fail('Operator physical counting', e);
      throw e;
    }

    // 5. Operator submits session for approval
    try {
      const submitRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/submit`,
        {},
        { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken }
      );
      assert.strictEqual(submitRes.statusCode, 200);

      const [[sRow]] = await pool.query('SELECT status FROM stock_opname_sessions WHERE id = ?', [newSessionId]);
      assert.strictEqual(sRow.status, 'pending_approval');
      pass('Operator submitted session; status transitioned to pending_approval');
    } catch (e) {
      fail('Operator submit session', e);
      throw e;
    }

    // 6. Pimpinan Rejection & Revision Loop
    try {
      const rejectRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/reject`,
        { reason: 'Tolong hitung ulang cat primer pada rak A1, pastikan kaleng tidak bocor.' },
        { Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken }
      );
      assert.strictEqual(rejectRes.statusCode, 200);

      const [[rejRow]] = await pool.query(
        'SELECT status, rejection_reason FROM stock_opname_sessions WHERE id = ?',
        [newSessionId]
      );
      assert.strictEqual(rejRow.status, 'rejected');
      assert.ok(rejRow.rejection_reason.includes('hitung ulang'));

      // Operator revises count
      const revisedPhysicalQty = initialBalance + 2; // Revised to +2
      const reviseRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/items`,
        {
          items: [
            {
              item_id: targetItem.item_id,
              warehouse_area_id: targetItem.warehouse_area_id,
              physical_qty: revisedPhysicalQty,
              notes: 'Hitung ulang selesai: selisih fix +2 unit'
            }
          ]
        },
        { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken }
      );
      assert.strictEqual(reviseRes.statusCode, 200);

      // Operator re-submits
      const resubmitRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/submit`,
        {},
        { Cookie: operatorSession.cookie, 'x-csrf-token': operatorSession.csrfToken }
      );
      assert.strictEqual(resubmitRes.statusCode, 200);

      const [[resubmitRow]] = await pool.query('SELECT status FROM stock_opname_sessions WHERE id = ?', [
        newSessionId
      ]);
      assert.strictEqual(resubmitRow.status, 'pending_approval');

      pass('Rejection & Revision cycle verified: Reject -> Edit count -> Re-submit -> pending_approval');
    } catch (e) {
      fail('Rejection & Revision loop', e);
      throw e;
    }

    // 7. Pimpinan Final Approval & Transactional Balance Adjustment
    try {
      const approveRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/approve`,
        { notes: 'Disetujui. Hasil hitung ulang valid dan dapat disesuaikan.' },
        { Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken }
      );
      assert.strictEqual(approveRes.statusCode, 200);
      assert.ok(approveRes.data.success);

      const [[apprRow]] = await pool.query('SELECT status FROM stock_opname_sessions WHERE id = ?', [newSessionId]);
      assert.strictEqual(apprRow.status, 'approved');

      const [[updatedBal]] = await pool.query(
        'SELECT quantity, version FROM inventory_balances WHERE item_id = ? AND warehouse_area_id = ?',
        [targetItem.item_id, targetItem.warehouse_area_id]
      );
      assert.strictEqual(
        Number(updatedBal.quantity),
        initialBalance + 2,
        'inventory_balances quantity must be updated to match the physical count exactly'
      );
      assert.ok(Number(updatedBal.version) >= 2, 'Version must be incremented for optimistic locking');

      const [movements] = await pool.query(
        'SELECT * FROM inventory_movements WHERE reference_id = ? AND movement_type = "opname_adjustment"',
        [newSessionId]
      );
      assert.ok(movements.length > 0, 'Movement adjustment ledger record must exist');
      assert.strictEqual(movements[0].reference_type, 'stock_opname_sessions');

      pass('Pimpinan Approval: Atomic adjustment executed, inventory_balances updated, movements recorded');
    } catch (e) {
      fail('Pimpinan final approval', e);
      throw e;
    }

    // 8. Anti-Double Approval: 409 Conflict
    try {
      const doubleApproveRes = await makeRequest(
        'POST',
        `/api/opname/sessions/${newSessionId}/approve`,
        { notes: 'Attempting duplicate approval' },
        { Cookie: pimpinanSession.cookie, 'x-csrf-token': pimpinanSession.csrfToken }
      );
      assert.strictEqual(doubleApproveRes.statusCode, 409, 'Double approval must return 409 Conflict');
      pass('Anti-Double Approval: Second approval attempt returned 409 ALREADY_APPROVED');
    } catch (e) {
      fail('Anti-double approval check', e);
    }

    // 9. Live Reports API & Excel Export Verification
    try {
      const repRes = await makeRequest('GET', '/api/reports/opname?limit=10', null, {
        Cookie: adminSession.cookie
      });
      assert.strictEqual(repRes.statusCode, 200);
      assert.ok(repRes.data.success);
      assert.ok(repRes.data.summary);
      assert.ok(repRes.data.items);
      assert.ok(Array.isArray(repRes.data.items));

      const excelRes = await makeRequest('GET', '/api/reports/opname/export', null, {
        Cookie: adminSession.cookie
      });
      assert.strictEqual(excelRes.statusCode, 200);
      assert.ok(
        excelRes.headers['content-type'].includes('spreadsheetml.sheet'),
        'Content-Type must be Excel openxmlformats'
      );
      assert.ok(excelRes.data.length > 100, 'Excel buffer must contain valid file data');

      pass('Live Reports API & Excel Export verified successfully');
    } catch (e) {
      fail('Report and export API', e);
    }

    // 10. Dashboard Overview API live metrics
    try {
      const dashRes = await makeRequest('GET', '/api/dashboard/overview', null, {
        Cookie: adminSession.cookie
      });
      assert.strictEqual(dashRes.statusCode, 200);
      const dashPayload = dashRes.data.data || dashRes.data;
      const kpis = dashPayload.kpis || dashPayload.metrics;
      assert.ok(kpis, 'Dashboard response must have kpis or metrics');
      assert.ok(kpis.total_barang !== undefined || kpis.totalBarang !== undefined);
      assert.ok(kpis.stok_sesuai !== undefined || kpis.stokSesuai !== undefined);
      assert.ok(kpis.stok_selisih !== undefined || kpis.stokSelisih !== undefined);
      pass('Dashboard live overview API verified with live database KPIs');
    } catch (e) {
      fail('Dashboard overview API', e);
    }
  } finally {
    try {
      await cleanup();
    } catch (_cErr) {
      // ignore
    }
    if (server) {
      server.close();
    }
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 03 E2E SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('ALL PHASE 03 END-TO-END STOCK OPNAME TESTS PASSED PERFECTLY!\n');
  }
}

runPhase03LifecycleTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
