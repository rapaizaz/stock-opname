/**
 * =============================================================================
 * PHASE 02.7 VERIFICATION SUITE - EMAIL OTP PASSWORD RECOVERY (BR-05)
 * Tests unconfigured SMTP refusal (no fake delivery), crypto OTP hashing,
 * non-enumeration, 60s resend cooldown, expiry, 5-attempt lockout, resend
 * invalidation, single-use OTP + resetToken, strong policy, session invalidation,
 * rate limiting, and clean frontend integration (zero DEMO_OTP / hardcoded email).
 * =============================================================================
 */

process.env.NODE_ENV = 'test';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const app = require('../server');
const { pool } = require('../config/database');
const emailService = require('../services/emailService');
const passwordResetService = require('../services/passwordResetService');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const ADMIN_USERNAME = 'acm.admin';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || 'AdityaAdmin#2026!';
const SUFFIX = Date.now().toString().slice(-6);
const TEMP_PASSWORD = 'TempOtp@2026Strong!';
const INITIAL_PASSWORD = 'OtpInitPass#2026Strong!';
const FINAL_PASSWORD = 'OtpFinalReset#2026Strong!';

let server = null;
let baseUrl = '';
let passed = 0;
let failed = 0;

const createdUserIds = [];
const testedEmails = [];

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

function extractOtpFromMail(mail) {
  const match = String(mail.text || '').match(/\b(\d{6})\b/);
  assert(match, 'Captured email did not contain a 6-digit OTP');
  return match[1];
}

async function cleanup() {
  emailService.setTransporterForTesting(null);

  if (testedEmails.length > 0) {
    const hashes = testedEmails.map((em) => passwordResetService.hashEmailForLimit(em.toLowerCase()));
    const hph = hashes.map(() => '?').join(', ');
    await pool.query(`DELETE FROM password_reset_rate_limits WHERE email_hash IN (${hph})`, hashes);
    const eph = testedEmails.map(() => '?').join(', ');
    await pool.query(`DELETE FROM password_reset_otps WHERE LOWER(email) IN (${eph})`, testedEmails.map((e) => e.toLowerCase()));
  }

  if (createdUserIds.length > 0) {
    const ph = createdUserIds.map(() => '?').join(', ');
    await pool.query(`DELETE FROM password_reset_otps WHERE user_id IN (${ph})`, createdUserIds);
    await pool.query(`DELETE FROM audit_logs WHERE target_user_id IN (${ph}) OR actor_id IN (${ph})`, [
      ...createdUserIds,
      ...createdUserIds
    ]);
    await pool.query(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
  }
}

async function runTests() {
  console.log('\n=============================================================================');
  console.log('O-STOCK ACM - PHASE 02.7 EMAIL OTP PASSWORD RECOVERY VERIFICATION SUITE');
  console.log('=============================================================================\n');

  const [[baselineUsers]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`[Test Server] Listening on ${baseUrl}\n`);

  const capturedMails = [];
  const adminClient = createHttpClient();
  const anonClient = createHttpClient();
  const testEmail = `p2otp.${SUFFIX}@adityacreatives.co.id`;
  const unknownEmail = `unknown.${SUFFIX}@adityacreatives.co.id`;
  const testUsername = `p2otp_${SUFFIX}`;
  testedEmails.push(testEmail, unknownEmail);

  const sessionA = createHttpClient();
  const sessionB = createHttpClient();

  try {
    await test('Frontend OTP integration guard: no hardcoded Hafiz123@stockopname or DEMO_OTP 123456', () => {
      const fpHtml = fs.readFileSync(path.join(ROOT_DIR, 'forgot-password.html'), 'utf8');
      const ecHtml = fs.readFileSync(path.join(ROOT_DIR, 'enter-code.html'), 'utf8');
      const ecJs = fs.readFileSync(path.join(ROOT_DIR, 'enter-code.js'), 'utf8');
      const cnpHtml = fs.readFileSync(path.join(ROOT_DIR, 'create-new-password.html'), 'utf8');

      assert(!fpHtml.includes('value="Hafiz123@stockopname"'), 'forgot-password.html must not hardcode default email value');
      assert(fpHtml.includes('api-config.js') && fpHtml.includes('ENDPOINTS.auth.forgotPassword'));
      assert(ecHtml.includes('api-config.js') && ecHtml.includes('enter-code.js'));
      assert(!ecJs.includes("DEMO_OTP = '123456'"), 'enter-code.js must not use hardcoded DEMO_OTP');
      assert(ecJs.includes('ENDPOINTS.auth.verifyResetOtp') && ecJs.includes('ENDPOINTS.auth.resendResetOtp'));
      assert(cnpHtml.includes('api-config.js') && cnpHtml.includes('ENDPOINTS.auth.resetPassword'));
    });

    await test('Refuses fake delivery when SMTP unconfigured (503 SMTP_NOT_CONFIGURED)', async () => {
      emailService.setTransporterForTesting(null);
      const res = await anonClient.post('/api/auth/forgot-password', { email: unknownEmail });
      if (!emailService.isSmtpConfigured()) {
        assert.strictEqual(res.status, 503);
        assert.strictEqual(res.json.code, 'SMTP_NOT_CONFIGURED');
      }
    });

    await test('Setup test user with 2 active sessions & inject test SMTP transporter', async () => {
      const loginRes = await adminClient.post('/api/auth/login', {
        username: ADMIN_USERNAME,
        password: ADMIN_PASSWORD
      });
      assert.strictEqual(loginRes.status, 200);
      const adminCsrf = loginRes.json.csrfToken;

      const cr = await adminClient.post(
        '/api/users',
        {
          name: 'OTP Recovery Tester',
          username: testUsername,
          email: testEmail,
          role: 'operator',
          area_gudang: 'Gudang Utama',
          temporaryPassword: TEMP_PASSWORD,
          confirmPassword: TEMP_PASSWORD
        },
        { headers: { 'X-CSRF-Token': adminCsrf } }
      );
      assert.strictEqual(cr.status, 201, cr.text);
      createdUserIds.push(cr.json.user.id);

      // Clear temporary password first
      const initLogin = await sessionA.post('/api/auth/login', {
        username: testUsername,
        password: TEMP_PASSWORD
      });
      await sessionA.post(
        '/api/auth/change-temporary-password',
        {
          currentPassword: TEMP_PASSWORD,
          newPassword: INITIAL_PASSWORD,
          confirmPassword: INITIAL_PASSWORD
        },
        { headers: { 'X-CSRF-Token': initLogin.json.csrfToken } }
      );
      sessionA.clearCookie();

      // Establish two live active sessions (Session A & Session B)
      assert.strictEqual(
        (await sessionA.post('/api/auth/login', { username: testUsername, password: INITIAL_PASSWORD })).status,
        200
      );
      assert.strictEqual(
        (await sessionB.post('/api/auth/login', { username: testUsername, password: INITIAL_PASSWORD })).status,
        200
      );
      assert.strictEqual((await sessionA.get('/api/dashboard/overview')).status, 200);
      assert.strictEqual((await sessionB.get('/api/dashboard/overview')).status, 200);

      // Attach test SMTP transport (allowed strictly under NODE_ENV=test)
      emailService.setTransporterForTesting({
        sendMail: async (mail) => {
          capturedMails.push(mail);
          return { messageId: `test-${capturedMails.length}` };
        }
      });
    });

    await test('Non-enumeration & Cooldown: unknown vs registered return uniform response, zero OTP leaked in JSON/DB, 60s resend cooldown enforced', async () => {
      const unkRes = await anonClient.post('/api/auth/forgot-password', { email: unknownEmail });
      assert.strictEqual(unkRes.status, 200);
      assert.strictEqual(capturedMails.length, 0, 'No email must be sent for unknown address');
      assert(!/\d{6}/.test(unkRes.text), 'Response must never leak OTP');

      // Cooldown applies identically to unknown emails to avoid timing/response side channel
      const unkCooldown = await anonClient.post('/api/auth/resend-reset-otp', { email: unknownEmail });
      assert.strictEqual(unkCooldown.status, 429);
      assert.strictEqual(unkCooldown.json.code, 'RESEND_COOLDOWN');

      // Registered email request
      const regRes = await anonClient.post('/api/auth/forgot-password', { email: testEmail });
      assert.strictEqual(regRes.status, 200);
      assert.strictEqual(regRes.json.message, unkRes.json.message, 'Responses for known vs unknown email must be identical');
      assert.strictEqual(capturedMails.length, 1);

      const otp1 = extractOtpFromMail(capturedMails[0]);
      assert(!regRes.text.includes(otp1), 'OTP must never be leaked in forgot-password API response');

      // Verify DB stores hashed OTP only (never plaintext)
      const [dbRows] = await pool.query(
        'SELECT otp_hash, otp_salt FROM password_reset_otps WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1',
        [testEmail.toLowerCase()]
      );
      assert.strictEqual(dbRows.length, 1);
      assert(!String(dbRows[0].otp_hash).includes(otp1), 'otp_hash must not store plaintext OTP');

      // Resend immediately blocked with 429 RESEND_COOLDOWN
      const cooldownRes = await anonClient.post('/api/auth/resend-reset-otp', { email: testEmail });
      assert.strictEqual(cooldownRes.status, 429);
      assert.strictEqual(cooldownRes.json.code, 'RESEND_COOLDOWN');
      assert.strictEqual(capturedMails.length, 1);
    });

    await test('Expired OTP rejected (400 OTP_EXPIRED)', async () => {
      const otp1 = extractOtpFromMail(capturedMails[0]);
      await pool.query(
        'UPDATE password_reset_otps SET expires_at = DATE_SUB(NOW(), INTERVAL 2 MINUTE) WHERE LOWER(email) = ?',
        [testEmail.toLowerCase()]
      );

      const expRes = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: otp1 });
      assert.strictEqual(expRes.status, 400);
      assert.strictEqual(expRes.json.code, 'OTP_EXPIRED');
    });

    await test('Resend invalidates old OTP, enforces max 5 failed attempts lockout & blocks even correct OTP afterwards', async () => {
      // Simulate cooldown elapsed by aging rate limit entry cleanly
      const emailHash = passwordResetService.hashEmailForLimit(testEmail.toLowerCase());
      await pool.query(
        "UPDATE password_reset_rate_limits SET created_at = DATE_SUB(NOW(), INTERVAL 90 SECOND) WHERE email_hash = ? AND action IN ('forgot', 'resend')",
        [emailHash]
      );

      const resendRes = await anonClient.post('/api/auth/resend-reset-otp', { email: testEmail });
      assert.strictEqual(resendRes.status, 200, resendRes.text);
      assert.strictEqual(capturedMails.length, 2);
      const otp2 = extractOtpFromMail(capturedMails[1]);

      // Wrong code picked deterministically not equal to otp2
      const wrongOtp = otp2 === '000000' ? '999999' : '000000';

      for (let attempt = 1; attempt <= 4; attempt += 1) {
        const bad = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: wrongOtp });
        assert.strictEqual(bad.status, 400);
        assert.strictEqual(bad.json.code, 'INVALID_OTP');
      }

      // 5th bad attempt locks out this OTP
      const fifth = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: wrongOtp });
      assert.strictEqual(fifth.status, 429);
      assert.strictEqual(fifth.json.code, 'OTP_MAX_ATTEMPTS_EXCEEDED');

      // Submitting the previously valid otp2 must now also fail cleanly
      const afterLock = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: otp2 });
      assert.strictEqual(afterLock.status, 400);
    });

    await test('Full Happy Path: fresh OTP -> verify single-use -> strong policy -> reset password -> invalidates ALL active sessions -> login with new password', async () => {
      const emailHash = passwordResetService.hashEmailForLimit(testEmail.toLowerCase());
      await pool.query('DELETE FROM password_reset_rate_limits WHERE email_hash = ?', [emailHash]);

      const req3 = await anonClient.post('/api/auth/forgot-password', { email: testEmail });
      assert.strictEqual(req3.status, 200, req3.text);
      assert.strictEqual(capturedMails.length, 3);
      const otp3 = extractOtpFromMail(capturedMails[2]);

      const verRes = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: otp3 });
      assert.strictEqual(verRes.status, 200, verRes.text);
      assert(verRes.json.resetToken, 'Expected single-use resetToken');
      const { resetToken } = verRes.json;

      // Single-use OTP: verifying otp3 again must fail
      const reuseOtp = await anonClient.post('/api/auth/verify-reset-otp', { email: testEmail, otp: otp3 });
      assert.strictEqual(reuseOtp.status, 400);

      // Weak password & mismatch rejected before consuming resetToken
      const weakRes = await anonClient.post('/api/auth/reset-password', {
        resetToken,
        newPassword: 'short',
        confirmPassword: 'short'
      });
      assert.strictEqual(weakRes.status, 400);
      assert.strictEqual(weakRes.json.code, 'WEAK_PASSWORD');

      const mismatchRes = await anonClient.post('/api/auth/reset-password', {
        resetToken,
        newPassword: FINAL_PASSWORD,
        confirmPassword: 'DifferentStrong#2026!'
      });
      assert.strictEqual(mismatchRes.status, 400);

      // Valid reset succeeds
      const okReset = await anonClient.post('/api/auth/reset-password', {
        resetToken,
        newPassword: FINAL_PASSWORD,
        confirmPassword: FINAL_PASSWORD
      });
      assert.strictEqual(okReset.status, 200, okReset.text);

      // Single-use resetToken: cannot reuse token a second time
      const reuseToken = await anonClient.post('/api/auth/reset-password', {
        resetToken,
        newPassword: 'AnotherStrong#2026!',
        confirmPassword: 'AnotherStrong#2026!'
      });
      assert.strictEqual(reuseToken.status, 400);
      assert.strictEqual(reuseToken.json.code, 'INVALID_OR_EXPIRED_RESET_TOKEN');

      // ALL pre-existing active sessions (Session A & Session B) MUST be invalidated immediately
      assert.strictEqual((await sessionA.get('/api/dashboard/overview')).status, 401);
      assert.strictEqual((await sessionB.get('/api/dashboard/overview')).status, 401);

      // Old password fails, new password works
      sessionA.clearCookie();
      const oldLogin = await sessionA.post('/api/auth/login', {
        username: testUsername,
        password: INITIAL_PASSWORD
      });
      assert.strictEqual(oldLogin.status, 401);

      const newLogin = await sessionA.post('/api/auth/login', {
        username: testUsername,
        password: FINAL_PASSWORD
      });
      assert.strictEqual(newLogin.status, 200, newLogin.text);
      assert.strictEqual(newLogin.json.mustChangePassword, false);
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

