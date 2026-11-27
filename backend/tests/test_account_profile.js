/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ACCOUNT PROFILE VERIFICATION SUITE
 * Tests backend APIs, DB migrations, RBAC/IDOR isolation, CSRF, upload magic
 * bytes, password change + session revocation, email OTP verification,
 * activities filtering, preferences persistence, and HTML/JS integration.
 * =============================================================================
 */

process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { pool } = require('../config/database');
const { runMigrations } = require('../scripts/runMigrations');
const authService = require('../services/authService');
const emailService = require('../services/emailService');
const profileService = require('../services/profileService');
const app = require('../server');

const TEST_PORT = 3015;
const ROOT_DIR = path.resolve(__dirname, '..', '..');

let server;
let passed = 0;
let failed = 0;

function assert(cond, label, details = '') {
  if (cond) {
    console.log(`[PASS] ${label}`);
    passed++;
  } else {
    console.error(`[FAIL] ${label}${details ? ` -- ${details}` : ''}`);
    failed++;
  }
}

function makeRequest({ method = 'GET', path: reqPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const reqHeaders = {
      Host: `127.0.0.1:${TEST_PORT}`,
      ...headers
    };

    let payload = null;
    if (body !== null && body !== undefined) {
      if (Buffer.isBuffer(body)) {
        payload = body;
      } else if (typeof body === 'string') {
        payload = Buffer.from(body, 'utf8');
      } else {
        payload = Buffer.from(JSON.stringify(body), 'utf8');
        if (!reqHeaders['Content-Type']) {
          reqHeaders['Content-Type'] = 'application/json';
        }
      }
      reqHeaders['Content-Length'] = payload.length;
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: reqPath,
        method,
        headers: reqHeaders
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawBuf = Buffer.concat(chunks);
          const rawText = rawBuf.toString('utf8');
          let json = null;
          try {
            json = JSON.parse(rawText);
          } catch (_err) {
            json = null;
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            cookies: res.headers['set-cookie'] || [],
            body: json,
            rawText,
            rawBuf
          });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractCookie(setCookies = [], name = 'acm_sid') {
  const hit = setCookies.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0] : '';
}

async function loginAs(identifier, password, userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36') {
  const res = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    headers: { 'User-Agent': userAgent },
    body: { username: identifier, password }
  });
  return {
    res,
    cookie: extractCookie(res.cookies),
    csrf: res.body && res.body.csrfToken
  };
}

function buildMinimalValidPngBuffer() {
  // Valid 1x1 transparent PNG signature + minimal IHDR + IEND bytes for magic-byte tests
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
    0xae, 0x42, 0x60, 0x82
  ]);
}

function buildMinimalValidWebpBuffer() {
  const buf = Buffer.alloc(24, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(16, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  return buf;
}

function buildMultipartBody(fieldName, filename, contentType, fileBuffer) {
  const boundary = '----OStockProfileTestBoundary987654';
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([header, fileBuffer, footer])
  };
}

async function runTests() {
  console.log('=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - ACCOUNT PROFILE & SECURITY VERIFICATION');
  console.log('=============================================================================\n');

  const createdUserIds = [];
  const uploadedFilenamesToCheck = [];

  try {
    await runMigrations();

    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, '127.0.0.1', () => {
        console.log(`Profile Test Server listening on http://127.0.0.1:${TEST_PORT}\n`);
        resolve();
      });
    });

    // -------------------------------------------------------------------------
    // 1. Seed isolated test accounts (Operator, Pimpinan, TempPassword)
    // -------------------------------------------------------------------------
    const ts = Date.now();
    const initialOpPwd = 'OpProfilePass#2026!';
    const opHash = await authService.hashPassword(initialOpPwd);
    const [opInsert] = await pool.query(
      `INSERT INTO users (name, username, email, password, role, area_gudang, must_change_password, is_active)
       VALUES (?, ?, ?, ?, 'operator', 'Gudang Utama', 0, 1)`,
      [`Operator Profile ${ts}`, `op_prof_${ts}`, `op_prof_${ts}@acm.test`, opHash]
    );
    const operatorId = opInsert.insertId;
    createdUserIds.push(operatorId);

    const pimPwd = 'PimProfilePass#2026!';
    const pimHash = await authService.hashPassword(pimPwd);
    const [pimInsert] = await pool.query(
      `INSERT INTO users (name, username, email, password, role, area_gudang, must_change_password, is_active)
       VALUES (?, ?, ?, ?, 'pimpinan', NULL, 0, 1)`,
      [`Pimpinan Profile ${ts}`, `pim_prof_${ts}`, `pim_prof_${ts}@acm.test`, pimHash]
    );
    const pimpinanId = pimInsert.insertId;
    createdUserIds.push(pimpinanId);

    const tmpPwd = 'TempPass#2026!';
    const tmpHash = await authService.hashPassword(tmpPwd);
    const [tmpInsert] = await pool.query(
      `INSERT INTO users (name, username, email, password, role, area_gudang, must_change_password, is_active)
       VALUES (?, ?, ?, ?, 'operator', 'Gudang Sparepart', 1, 1)`,
      [`Temp User ${ts}`, `tmp_prof_${ts}`, `tmp_prof_${ts}@acm.test`, tmpHash]
    );
    const tempUserId = tmpInsert.insertId;
    createdUserIds.push(tempUserId);

    // Verify fresh never-logged-in user reports null metadata (no fake defaults)
    const freshProf = await profileService.getProfile(operatorId);
    assert(freshProf.user.last_login_at === null, 'Fresh user never fabricates last_login_at');
    assert(freshProf.user.last_login_device === null, 'Fresh user never fabricates last_login_device');

    // -------------------------------------------------------------------------
    // 2. Unauthenticated, Static Protection & Temp-Password Guards
    // -------------------------------------------------------------------------
    const unauthApi = await makeRequest({ path: '/api/profile' });
    assert(unauthApi.statusCode === 401, 'Unauthenticated GET /api/profile rejected (401)');

    const unauthPage = await makeRequest({ path: '/profile.html' });
    assert(
      unauthPage.statusCode === 302 && unauthPage.headers.location === '/index.html',
      'Unauthenticated GET /profile.html redirects to /index.html'
    );

    const blockedBackendStatic = await makeRequest({ path: '/backend/.env' });
    assert(blockedBackendStatic.statusCode === 404, 'Direct static access to /backend/.env blocked (404)');

    const tempLogin = await loginAs(`tmp_prof_${ts}`, tmpPwd);
    const tempProfRes = await makeRequest({
      path: '/api/profile',
      headers: { Cookie: tempLogin.cookie }
    });
    assert(
      tempProfRes.statusCode === 403 && tempProfRes.body.code === 'PASSWORD_CHANGE_REQUIRED',
      'Pending temporary-password account blocked from /api/profile (403)'
    );

    const tempPageRes = await makeRequest({
      path: '/profile.html',
      headers: { Cookie: tempLogin.cookie }
    });
    assert(
      tempPageRes.statusCode === 302 && tempPageRes.headers.location === '/change-password.html',
      'Pending temporary-password account redirected from /profile.html to /change-password.html'
    );

    // -------------------------------------------------------------------------
    // 3. Role Access Parity (Admin, Operator, Pimpinan) & Real Login Metadata
    // -------------------------------------------------------------------------
    const adminSess = await loginAs('acm.admin', 'AdityaAdmin#2026!');
    const opSess1 = await loginAs(`op_prof_${ts}`, initialOpPwd, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36');
    const opSess2 = await loginAs(`op_prof_${ts}`, initialOpPwd, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Firefox/128.0');
    const pimSess = await loginAs(`pim_prof_${ts}`, pimPwd);

    const [adminProf, opProf, pimProf] = await Promise.all([
      makeRequest({ path: '/api/profile', headers: { Cookie: adminSess.cookie } }),
      makeRequest({ path: '/api/profile', headers: { Cookie: opSess1.cookie } }),
      makeRequest({ path: '/api/profile', headers: { Cookie: pimSess.cookie } })
    ]);

    assert(adminProf.statusCode === 200 && adminProf.body.user.warehouse_assignment === 'Seluruh Gudang', 'Admin profile loads with Seluruh Gudang');
    assert(opProf.statusCode === 200 && opProf.body.user.warehouse_assignment === 'Gudang Utama', 'Operator profile loads real area_gudang (Gudang Utama)');
    assert(pimProf.statusCode === 200 && pimProf.body.user.warehouse_assignment === 'Seluruh Gudang', 'Pimpinan profile loads Seluruh Gudang');
    assert(Boolean(opProf.body.user.last_login_at), 'Logged-in operator shows real last_login_at');
    assert(opProf.body.user.last_login_device && opProf.body.user.last_login_device.includes('Firefox 128'), 'Last login device parses real User-Agent cleanly');
    assert(opProf.body.user.password === undefined, 'Profile response never leaks password hash');

    // -------------------------------------------------------------------------
    // 4. CSRF, Restricted Privilege Fields, Name/Email Edit & Uniqueness
    // -------------------------------------------------------------------------
    const noCsrfPatch = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie },
      body: { name: 'Should Fail No CSRF' }
    });
    assert(noCsrfPatch.statusCode === 403 && noCsrfPatch.body.code === 'CSRF_INVALID', 'PATCH /api/profile without CSRF token rejected (403)');

    const privEscalationAttempt = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { name: 'Escalated', role: 'admin', is_active: true, area_gudang: 'ALL' }
    });
    assert(privEscalationAttempt.statusCode === 403 && privEscalationAttempt.body.code === 'FORBIDDEN_FIELD_UPDATE', 'Attempting to modify role/status/warehouse on /api/profile rejected (403)');

    const updateNameRes = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { name: `Operator Updated ${ts}`, email: `op_prof_${ts}@acm.test` }
    });
    assert(updateNameRes.statusCode === 200 && updateNameRes.body.user.name === `Operator Updated ${ts}`, 'Updating own Nama Lengkap succeeds');

    const dupEmailRes = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        name: `Operator Updated ${ts}`,
        email: 'admin@adityacreatives.co.id',
        currentPassword: initialOpPwd
      }
    });
    assert(dupEmailRes.statusCode === 409 && dupEmailRes.body.code === 'EMAIL_ALREADY_EXISTS', 'Duplicate email rejected (409)');

    const missingPwdEmailChange = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { name: `Operator Updated ${ts}`, email: `op_new_${ts}@acm.test` }
    });
    assert(missingPwdEmailChange.statusCode === 400 && missingPwdEmailChange.body.code === 'CURRENT_PASSWORD_REQUIRED', 'Email change requires current password confirmation');

    // Direct re-auth email update (when SMTP disabled)
    const directEmailRes = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        name: `Operator Updated ${ts}`,
        email: `op_direct_${ts}@acm.test`,
        currentPassword: initialOpPwd
      }
    });
    assert(
      directEmailRes.statusCode === 200 && directEmailRes.body.user.email === `op_direct_${ts}@acm.test`,
      'Direct email change with current password works when SMTP is unconfigured'
    );

    // Email change OTP verification mode (simulated SMTP transporter in NODE_ENV=test)
    let capturedEmailOtp = null;
    emailService.setTransporterForTesting({
      sendMail: async (mailOpts) => {
        const match = String(mailOpts.text || '').match(/Kode Verifikasi Email Anda adalah:\s*(\d{6})/);
        if (match) capturedEmailOtp = match[1];
        return { messageId: 'test-msg-id' };
      }
    });

    const smtpEmailReq = await makeRequest({
      method: 'PATCH',
      path: '/api/profile',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        name: `Operator Updated ${ts}`,
        email: `op_verified_${ts}@acm.test`,
        currentPassword: initialOpPwd
      }
    });
    assert(
      smtpEmailReq.statusCode === 200 &&
        smtpEmailReq.body.requiresEmailVerification === true &&
        smtpEmailReq.body.user.email === `op_direct_${ts}@acm.test` &&
        Boolean(capturedEmailOtp),
      'When SMTP is active, email change sends 6-digit OTP and holds old email until verified'
    );

    const wrongOtpRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/verify-email',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { otp: '000000' }
    });
    if (capturedEmailOtp !== '000000') {
      assert(wrongOtpRes.statusCode === 400, 'Invalid email verification OTP rejected (400)');
    }

    const validOtpRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/verify-email',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { otp: capturedEmailOtp }
    });
    assert(
      validOtpRes.statusCode === 200 && validOtpRes.body.user.email === `op_verified_${ts}@acm.test`,
      'Valid 6-digit email verification OTP updates login email in MySQL'
    );
    emailService.setTransporterForTesting(null);

    // -------------------------------------------------------------------------
    // 5. Profile Photo Upload Validation, Serving & Old File Cleanup
    // -------------------------------------------------------------------------
    const svgSpoof = buildMultipartBody(
      'avatar',
      'evil.png',
      'image/png',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8')
    );
    const svgRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/avatar',
      headers: {
        Cookie: opSess1.cookie,
        'X-CSRF-Token': opSess1.csrf,
        'Content-Type': svgSpoof.contentType
      },
      body: svgSpoof.body
    });
    assert(svgRes.statusCode === 400 && svgRes.body.code === 'INVALID_IMAGE_TYPE', 'Spoofed SVG upload with image/png MIME rejected (400)');

    const textSpoof = buildMultipartBody(
      'avatar',
      'shell.png',
      'image/png',
      Buffer.from('MZ\x90\x00not a real png binary executable payload', 'utf8')
    );
    const spoofRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/avatar',
      headers: {
        Cookie: opSess1.cookie,
        'X-CSRF-Token': opSess1.csrf,
        'Content-Type': textSpoof.contentType
      },
      body: textSpoof.body
    });
    assert(spoofRes.statusCode === 400 && spoofRes.body.code === 'INVALID_IMAGE_MAGIC_BYTES', 'Non-image magic bytes disguised as PNG rejected (400)');

    const oversizedBuf = Buffer.concat([buildMinimalValidPngBuffer(), Buffer.alloc(2 * 1024 * 1024 + 512, 0)]);
    const overRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/avatar',
      headers: {
        Cookie: opSess1.cookie,
        'X-CSRF-Token': opSess1.csrf,
        'Content-Type': 'image/png'
      },
      body: oversizedBuf
    });
    assert(overRes.statusCode === 413, 'Oversized avatar > 2 MB rejected (413)');

    const pngMultipart = buildMultipartBody('avatar', 'my-avatar.png', 'image/png', buildMinimalValidPngBuffer());
    const uploadPngRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/avatar',
      headers: {
        Cookie: opSess1.cookie,
        'X-CSRF-Token': opSess1.csrf,
        'Content-Type': pngMultipart.contentType
      },
      body: pngMultipart.body
    });
    assert(uploadPngRes.statusCode === 200 && Boolean(uploadPngRes.body.user.avatar_url), 'Valid PNG multipart avatar upload succeeds');

    const [[rowAfterPng]] = await pool.query('SELECT avatar_filename FROM users WHERE id = ?', [operatorId]);
    const firstAvatarFilename = rowAfterPng.avatar_filename;
    if (firstAvatarFilename) uploadedFilenamesToCheck.push(firstAvatarFilename);

    const fetchAvatarRes = await makeRequest({
      path: '/api/profile/avatar',
      headers: { Cookie: opSess1.cookie }
    });
    assert(
      fetchAvatarRes.statusCode === 200 &&
        fetchAvatarRes.headers['content-type'] === 'image/png' &&
        fetchAvatarRes.headers['x-content-type-options'] === 'nosniff',
      'Authenticated GET /api/profile/avatar serves real PNG with nosniff header'
    );

    // Replace PNG with WebP -> verify old PNG deleted from disk
    const webpMultipart = buildMultipartBody('avatar', 'new-avatar.webp', 'image/webp', buildMinimalValidWebpBuffer());
    const uploadWebpRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/avatar',
      headers: {
        Cookie: opSess1.cookie,
        'X-CSRF-Token': opSess1.csrf,
        'Content-Type': webpMultipart.contentType
      },
      body: webpMultipart.body
    });
    const [[rowAfterWebp]] = await pool.query('SELECT avatar_filename FROM users WHERE id = ?', [operatorId]);
    const secondAvatarFilename = rowAfterWebp.avatar_filename;
    if (secondAvatarFilename) uploadedFilenamesToCheck.push(secondAvatarFilename);
    assert(
      uploadWebpRes.statusCode === 200 &&
        firstAvatarFilename &&
        !fs.existsSync(path.join(profileService.AVATAR_UPLOAD_DIR, firstAvatarFilename)) &&
        fs.existsSync(path.join(profileService.AVATAR_UPLOAD_DIR, secondAvatarFilename)),
      'Replacing avatar cleans up previous file on disk'
    );

    const deleteAvatarRes = await makeRequest({
      method: 'DELETE',
      path: '/api/profile/avatar',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf }
    });
    assert(
      deleteAvatarRes.statusCode === 200 &&
        deleteAvatarRes.body.user.avatar_url === null &&
        !fs.existsSync(path.join(profileService.AVATAR_UPLOAD_DIR, secondAvatarFilename)),
      'DELETE /api/profile/avatar removes DB reference and disk file'
    );

    // -------------------------------------------------------------------------
    // 6. Active Sessions Isolation & Selective Revocation
    // -------------------------------------------------------------------------
    const opSessionsRes = await makeRequest({
      path: '/api/profile/sessions',
      headers: { Cookie: opSess1.cookie }
    });
    const opSessions = (opSessionsRes.body && opSessionsRes.body.sessions) || [];
    const currentSessObj = opSessions.find((s) => s.isCurrent);
    const otherSessObj = opSessions.find((s) => !s.isCurrent);
    assert(opSessionsRes.statusCode === 200 && opSessions.length >= 2 && currentSessObj && otherSessObj, 'Active sessions list returns >= 2 real sessions with current flagged');

    // Cross-user isolation: Pimpinan cannot list or revoke Operator session
    const pimSessionsRes = await makeRequest({
      path: '/api/profile/sessions',
      headers: { Cookie: pimSess.cookie }
    });
    const pimIds = new Set(((pimSessionsRes.body && pimSessionsRes.body.sessions) || []).map((s) => s.id));
    assert(!pimIds.has(otherSessObj.id), 'User B sessions list never exposes User A session IDs');

    const crossRevokeRes = await makeRequest({
      method: 'DELETE',
      path: `/api/profile/sessions/${otherSessObj.id}`,
      headers: { Cookie: pimSess.cookie, 'X-CSRF-Token': pimSess.csrf }
    });
    assert(crossRevokeRes.statusCode === 404, 'User B cannot revoke User A session (IDOR blocked with 404)');

    const selfRevokeRes = await makeRequest({
      method: 'DELETE',
      path: `/api/profile/sessions/${currentSessObj.id}`,
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf }
    });
    assert(selfRevokeRes.statusCode === 400 && selfRevokeRes.body.code === 'CANNOT_REVOKE_CURRENT_SESSION', 'Revoking own current session via list blocked (400)');

    const validRevokeRes = await makeRequest({
      method: 'DELETE',
      path: `/api/profile/sessions/${otherSessObj.id}`,
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf }
    });
    assert(validRevokeRes.statusCode === 200, 'Revoking other own device session succeeds');

    const revokedCheckMe = await makeRequest({
      path: '/api/auth/me',
      headers: { Cookie: opSess2.cookie }
    });
    assert(revokedCheckMe.body && revokedCheckMe.body.authenticated === false, 'Revoked session cookie is immediately rejected on /api/auth/me');

    // -------------------------------------------------------------------------
    // 7. Activities Scoping, Filters, Date Validation & Preferences Persistence
    // -------------------------------------------------------------------------
    const opActivitiesRes = await makeRequest({
      path: '/api/profile/activities?type=profile&limit=10&page=1',
      headers: { Cookie: opSess1.cookie }
    });
    const opActs = (opActivitiesRes.body && opActivitiesRes.body.activities) || [];
    assert(
      opActivitiesRes.statusCode === 200 &&
        opActs.length > 0 &&
        opActs.every((a) => a.category === 'profile'),
      'Aktivitas Saya filters own profile actions cleanly'
    );

    const invalidDateRangeRes = await makeRequest({
      path: '/api/profile/activities?startDate=2026-12-31&endDate=2026-01-01',
      headers: { Cookie: opSess1.cookie }
    });
    assert(invalidDateRangeRes.statusCode === 400, 'Invalid activity date range (startDate > endDate) rejected (400)');

    // Check Pimpinan activities contain zero operator actions
    const pimActivitiesRes = await makeRequest({
      path: '/api/profile/activities?limit=50',
      headers: { Cookie: pimSess.cookie }
    });
    const pimActs = (pimActivitiesRes.body && pimActivitiesRes.body.activities) || [];
    const leakedOpAct = pimActs.some((a) => String(a.description || '').includes(`op_verified_${ts}`));
    assert(!leakedOpAct, 'Activities endpoint strictly isolates logged-in user audit rows');

    // Preferences persistence
    const badPrefRes = await makeRequest({
      method: 'PATCH',
      path: '/api/profile/preferences',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { rows_per_page: 99 }
    });
    assert(badPrefRes.statusCode === 400, 'Invalid preference value rejected by Zod (400)');

    const savePrefRes = await makeRequest({
      method: 'PATCH',
      path: '/api/profile/preferences',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: { date_format: 'YYYY_MM_DD', rows_per_page: 20, in_app_notifications: false }
    });
    assert(
      savePrefRes.statusCode === 200 &&
        savePrefRes.body.preferences.date_format === 'YYYY_MM_DD' &&
        savePrefRes.body.preferences.rows_per_page === 20 &&
        savePrefRes.body.preferences.in_app_notifications === false,
      'Preferences update persisted in MySQL'
    );

    // -------------------------------------------------------------------------
    // 8. Change Password + Audit Hygiene + Full Session Invalidation & Relogin
    // -------------------------------------------------------------------------
    const opExtraSess = await loginAs(`op_verified_${ts}@acm.test`, initialOpPwd);
    assert(opExtraSess.res.statusCode === 200, 'Operator secondary session created before password change');

    const wrongCurPwd = await makeRequest({
      method: 'POST',
      path: '/api/profile/change-password',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        currentPassword: 'WrongPassword#2026!',
        newPassword: 'BrandNewStrongPwd#99',
        confirmPassword: 'BrandNewStrongPwd#99'
      }
    });
    assert(wrongCurPwd.statusCode === 400 && wrongCurPwd.body.code === 'INVALID_CURRENT_PASSWORD', 'Change password rejects incorrect current password (400)');

    const weakPwd = await makeRequest({
      method: 'POST',
      path: '/api/profile/change-password',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        currentPassword: initialOpPwd,
        newPassword: 'short',
        confirmPassword: 'short'
      }
    });
    assert(weakPwd.statusCode === 400 && weakPwd.body.code === 'PASSWORD_POLICY_FAILED', 'Change password enforces >= 12 char password policy');

    const newOpPwd = 'NewOperatorStrong#8826!';
    const changePwdRes = await makeRequest({
      method: 'POST',
      path: '/api/profile/change-password',
      headers: { Cookie: opSess1.cookie, 'X-CSRF-Token': opSess1.csrf },
      body: {
        currentPassword: initialOpPwd,
        newPassword: newOpPwd,
        confirmPassword: newOpPwd
      }
    });
    assert(
      changePwdRes.statusCode === 200 && changePwdRes.body.requiresRelogin === true,
      'POST /api/profile/change-password succeeds and requests relogin'
    );

    // Both opSess1 and opExtraSess must now be invalidated!
    const [checkOld1, checkOld2] = await Promise.all([
      makeRequest({ path: '/api/profile', headers: { Cookie: opSess1.cookie } }),
      makeRequest({ path: '/api/profile', headers: { Cookie: opExtraSess.cookie } })
    ]);
    assert(
      checkOld1.statusCode === 401 && checkOld2.statusCode === 401,
      'Password change invalidates BOTH current and other active sessions'
    );

    // Audit log must NEVER store plaintext password strings
    const [pwdAudits] = await pool.query(
      `SELECT action, details FROM audit_logs WHERE actor_id = ? AND action IN ('PROFILE_PASSWORD_CHANGED', 'PROFILE_PASSWORD_CHANGE_FAILED')`,
      [operatorId]
    );
    const hasPlaintextLeak = pwdAudits.some(
      (r) =>
        (r.details && r.details.includes(initialOpPwd)) ||
        (r.details && r.details.includes(newOpPwd)) ||
        (r.details && r.details.includes('WrongPassword#2026!'))
    );
    assert(pwdAudits.length >= 2 && !hasPlaintextLeak, 'Password change audit logs contain zero plaintext passwords');

    // Old password rejected, new password succeeds, and preferences stayed intact!
    const oldLogin = await loginAs(`op_verified_${ts}@acm.test`, initialOpPwd);
    const newLogin = await loginAs(`op_verified_${ts}@acm.test`, newOpPwd);
    assert(oldLogin.res.statusCode === 401, 'Old password rejected on login after change');
    assert(newLogin.res.statusCode === 200, 'New password accepted on login after change');

    const rehydratedPrefs = await makeRequest({
      path: '/api/profile/preferences',
      headers: { Cookie: newLogin.cookie }
    });
    assert(
      rehydratedPrefs.statusCode === 200 &&
        rehydratedPrefs.body.preferences.date_format === 'YYYY_MM_DD' &&
        rehydratedPrefs.body.preferences.rows_per_page === 20 &&
        rehydratedPrefs.body.preferences.in_app_notifications === false,
      'Preferences survive password change & fresh re-login'
    );

    // -------------------------------------------------------------------------
    // 9. Frontend File & Dropdown Integration Checks
    // -------------------------------------------------------------------------
    const requiredFiles = [
      'profile.html',
      'profile.css',
      'profile.js',
      'profile-dropdown.css',
      'account-menu.js'
    ];
    for (const f of requiredFiles) {
      assert(fs.existsSync(path.join(ROOT_DIR, f)), `File ${f} exists`);
    }

    const appPages = [
      'dashboard.html',
      'detail-opname.html',
      'data-barang.html',
      'gudang.html',
      'laporan.html',
      'manage-user.html',
      'profile.html'
    ];
    for (const p of appPages) {
      const html = fs.readFileSync(path.join(ROOT_DIR, p), 'utf8');
      assert(
        html.includes('profile-dropdown.css') &&
          html.includes('account-menu.js') &&
          html.includes('href="profile.html"') &&
          html.includes('href="profile.html?tab=security"') &&
          html.includes('href="profile.html?tab=activities"') &&
          html.includes('id="logoutBtn"'),
        `Page ${p} includes unified navbar profile dropdown links and assets`
      );
    }

    const profileHtml = fs.readFileSync(path.join(ROOT_DIR, 'profile.html'), 'utf8');
    assert(
      !profileHtml.includes('Mode Gelap') &&
        !profileHtml.includes('Dark Mode') &&
        !profileHtml.includes('Chrome 157.0') &&
        !profileHtml.includes('12 Jan 2025'),
      'profile.html contains zero hardcoded mockup placeholders or fake dark mode toggles'
    );
  } finally {
    emailService.setTransporterForTesting(null);

    if (createdUserIds.length > 0) {
      const ph = createdUserIds.map(() => '?').join(', ');
      await pool.query(`DELETE FROM audit_logs WHERE actor_id IN (${ph}) OR target_user_id IN (${ph})`, [
        ...createdUserIds,
        ...createdUserIds
      ]);
      await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);

      // Clean test sessions for test users
      const [sessRows] = await pool.query('SELECT session_id, data FROM sessions');
      const toDelete = [];
      for (const s of sessRows) {
        try {
          const parsed = typeof s.data === 'string' ? JSON.parse(s.data) : s.data;
          if (parsed && parsed.user && createdUserIds.includes(Number(parsed.user.id))) {
            toDelete.push(s.session_id);
          }
        } catch (_e) {
          // ignore
        }
      }
      if (toDelete.length > 0) {
        const sph = toDelete.map(() => '?').join(', ');
        await pool.query(`DELETE FROM sessions WHERE session_id IN (${sph})`, toDelete);
      }
    }

    for (const fname of uploadedFilenamesToCheck) {
      const fp = path.join(profileService.AVATAR_UPLOAD_DIR, fname);
      if (fs.existsSync(fp)) {
        try {
          fs.unlinkSync(fp);
        } catch (_e) {
          // ignore
        }
      }
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();
  }

  console.log('\n=============================================================================');
  console.log(`ACCOUNT PROFILE SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('[FATAL] test_account_profile failed:', err);
  process.exit(1);
});
