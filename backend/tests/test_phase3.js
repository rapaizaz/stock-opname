/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PHASE 3 TEST SUITE
 * Authentication & Login System (Real MySQL Session, Bcrypt, Remember Me, Logout)
 * =============================================================================
 */

const http = require('http');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = require('../server');
const { pool } = require('../config/database');

let server;
const TEST_PORT = 3002;

// Helper to make HTTP requests with cookie support
function makeRequest({ method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const postData = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;

    const reqHeaders = { ...headers };
    if (postData) {
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      reqHeaders['Content-Length'] = Buffer.byteLength(postData);
    }

    const options = {
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method,
      headers: reqHeaders
    };

    const req = http.request(options, (res) => {
      let resBody = '';
      res.on('data', chunk => { resBody += chunk; });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(resBody);
        } catch (e) {
          parsed = resBody;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          cookies: res.headers['set-cookie'] || [],
          body: parsed
        });
      });
    });

    req.on('error', err => reject(err));
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

// Extract session cookie string for subsequent requests
function extractCookie(setCookieHeaders, cookieName = 'acm_sid') {
  if (!setCookieHeaders) return '';
  const match = setCookieHeaders.find(c => c.startsWith(`${cookieName}=`));
  if (!match) return '';
  return match.split(';')[0];
}

async function runTests() {
  console.log('=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 3 TEST SUITE');
  console.log('Authentication & Login System with Real MySQL Session');
  console.log('=============================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName} ${details ? '- ' + details : ''}`);
      failed++;
    }
  }

  try {
    // 1. Start Server on TEST_PORT
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => {
        console.log(`Phase 3 Test Server listening at http://127.0.0.1:${TEST_PORT}\n`);
        resolve();
      });
    });

    // -------------------------------------------------------------------------
    // GROUP A: LOGIN TESTS
    // -------------------------------------------------------------------------
    console.log('--- GROUP A: Login Scenarios ---');

    // A1. Valid username login
    const loginUserRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: {
        username: 'acm.admin',
        password: 'AdityaAdmin#2026!',
        rememberMe: false
      }
    });
    assert(loginUserRes.statusCode === 200, 'A1. Login with valid username returns HTTP 200');
    assert(loginUserRes.body.success === true, 'A1. Login with valid username returns success: true');
    assert(loginUserRes.body.user && loginUserRes.body.user.role === 'admin', 'A1. User object returned with role admin');
    assert(loginUserRes.body.user.password === undefined, 'A1. Password is NOT exposed in response');

    const adminCookie = extractCookie(loginUserRes.cookies);
    assert(adminCookie.length > 0, 'A1. Session cookie (acm_sid) returned in Set-Cookie header');

    // A2. Valid email login
    const loginEmailRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: {
        username: 'john.doe@adityacreatives.co.id',
        password: 'Password123!',
        rememberMe: true
      }
    });
    assert(loginEmailRes.statusCode === 200, 'A2. Login with valid email returns HTTP 200');
    assert(loginEmailRes.body.user && loginEmailRes.body.user.username === 'john.doe', 'A2. User identified correctly by email');

    const rememberCookieHeader = loginEmailRes.cookies.find(c => c.includes('acm_sid='));
    const isPersistent = rememberCookieHeader && (rememberCookieHeader.toLowerCase().includes('expires=') || rememberCookieHeader.toLowerCase().includes('max-age='));
    assert(isPersistent, 'A2. Remember Me sets persistent expiration date in cookie header');

    // A3. Wrong password
    const wrongPassRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: {
        username: 'acm.admin',
        password: 'CompletelyWrongPassword!'
      }
    });
    assert(wrongPassRes.statusCode === 401, 'A3. Login with wrong password returns HTTP 401');
    assert(wrongPassRes.body.success === false, 'A3. Returns success: false');
    assert(wrongPassRes.body.message.includes('salah'), 'A3. Generic error message returned');

    // A4. Non-existent username
    const nonExistentRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: {
        username: 'non.existent.user@random.org',
        password: 'SomePassword#123'
      }
    });
    assert(nonExistentRes.statusCode === 401, 'A4. Login with unregistered user returns HTTP 401');
    assert(nonExistentRes.body.message.includes('salah'), 'A4. Same generic error returned (prevents enumeration)');

    // A5. Empty inputs
    const emptyRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: { username: '', password: '' }
    });
    assert(emptyRes.statusCode === 400, 'A5. Login with empty inputs returns HTTP 400');

    // A6. Inactive account (is_active = 0)
    const inactiveRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/login',
      body: {
        username: 'inactive.user',
        password: 'Password123!'
      }
    });
    assert(inactiveRes.statusCode === 403, 'A6. Login with inactive account returns HTTP 403 Forbidden');
    assert(inactiveRes.body.message.toLowerCase().includes('dinonaktifkan'), 'A6. Error message informs account is inactive');

    // -------------------------------------------------------------------------
    // GROUP B: SESSION MANAGEMENT & GET /api/auth/me
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP B: Session Verification & /api/auth/me ---');

    // B1. /api/auth/me with valid session cookie
    const meRes = await makeRequest({
      method: 'GET',
      path: '/api/auth/me',
      headers: { 'Cookie': adminCookie }
    });
    assert(meRes.statusCode === 200, 'B1. /api/auth/me with cookie returns HTTP 200');
    assert(meRes.body.authenticated === true, 'B1. authenticated: true');
    assert(meRes.body.user && meRes.body.user.username === 'acm.admin', 'B1. Current user profile matches logged-in user');

    // B2. Repeat request (simulating page refresh)
    const meRefreshRes = await makeRequest({
      method: 'GET',
      path: '/api/auth/me',
      headers: { 'Cookie': adminCookie }
    });
    assert(meRefreshRes.body.authenticated === true, 'B2. Session persists across requests (page refresh)');

    // B3. /api/auth/me without session cookie
    const noCookieRes = await makeRequest({
      method: 'GET',
      path: '/api/auth/me'
    });
    assert(noCookieRes.statusCode === 200, 'B3. /api/auth/me without cookie returns HTTP 200');
    assert(noCookieRes.body.authenticated === false, 'B3. authenticated: false without cookie');
    assert(noCookieRes.body.user === null, 'B3. user: null without cookie');

    // -------------------------------------------------------------------------
    // GROUP C: LOGOUT
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP C: Logout Scenarios ---');

    const logoutRes = await makeRequest({
      method: 'POST',
      path: '/api/auth/logout',
      headers: { 'Cookie': adminCookie }
    });
    assert(logoutRes.statusCode === 200, 'C1. POST /api/auth/logout returns HTTP 200');
    assert(logoutRes.body.success === true, 'C1. Logout response has success: true');

    const logoutCookieHeader = logoutRes.cookies.find(c => c.includes('acm_sid='));
    assert(logoutCookieHeader && (logoutCookieHeader.includes('Expires=Thu, 01 Jan 1970') || logoutCookieHeader.includes('Max-Age=0')), 'C2. Logout clears session cookie in browser');

    // C3. Verify old session is now rejected
    const postLogoutMe = await makeRequest({
      method: 'GET',
      path: '/api/auth/me',
      headers: { 'Cookie': adminCookie }
    });
    assert(postLogoutMe.body.authenticated === false, 'C3. Old session cookie is rejected after logout');

    // -------------------------------------------------------------------------
    // GROUP D: FRONTEND INTEGRATION VERIFICATION
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP D: Frontend Code Verification ---');
    const fs = require('fs');
    const scriptJs = fs.readFileSync(path.join(__dirname, '..', '..', 'script.js'), 'utf8');
    const apiConfig = require('../../api-config.js');

    assert(scriptJs.includes('/auth/login'), 'D1. script.js sends request to /auth/login');
    assert(scriptJs.includes('credentials: \'include\'') || scriptJs.includes('credentials: "include"'), 'D2. script.js uses credentials: "include"');
    assert(scriptJs.includes('/auth/me'), 'D3. script.js checks session via /auth/me');
    assert(scriptJs.includes('setButtonLoading'), 'D4. script.js manages button loading state');
    assert(scriptJs.includes('resolveAppRedirect') && scriptJs.includes('isFileProtocol'), 'D5. script.js resolves redirects safely without file:///C:/dashboard.html');
    assert(
      typeof apiConfig.resolveRedirectUrl === 'function' &&
      apiConfig.resolveRedirectUrl('/dashboard.html') === 'http://localhost:3000/dashboard.html' &&
      apiConfig.resolveRedirectUrl('C:/dashboard.html') === 'http://localhost:3000/dashboard.html',
      'D6. api-config.js resolveRedirectUrl prevents C:/dashboard.html & file:// redirects'
    );

  } catch (err) {
    console.error('Test runner exception:', err);
    failed++;
  } finally {
    if (server) {
      server.close();
    }
    await pool.end();
  }

  console.log('\n=============================================================================');
  console.log(`PHASE 3 TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');

  if (failed === 0) {
    console.log('PHASE 3 ALL AUTHENTICATION TESTS PASSED 100%!\n');
    process.exit(0);
  } else {
    console.error(`PHASE 3 FAILED WITH ${failed} ERRORS.\n`);
    process.exit(1);
  }
}

runTests();
