/**
 * =============================================================================
 * PHASE 2 - COMPREHENSIVE BACKEND TEST SUITE
 * =============================================================================
 */

const http = require('http');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const app = require('../server');
const { testConnection, pool } = require('../config/database');

let server;
const TEST_PORT = 3001; // Use 3001 for test suite to avoid conflicts

// Helper to make HTTP requests to the running server
function makeRequest({ method = 'GET', path = '/', headers = {} }) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method,
      headers
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(body);
        } catch (e) {
          parsed = body;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: parsed
        });
      });
    });

    req.on('error', err => reject(err));
    req.end();
  });
}

async function runTests() {
  console.log('=============================================================================');
  console.log('PT ADITYA CREATIVES MANUFACTURING - PHASE 2 TEST SUITE');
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
    // 1. Test Direct MySQL Connection
    console.log('--- 1. Testing MySQL Database Connection ---');
    const dbStatus = await testConnection();
    assert(dbStatus.connected === true, 'MySQL pool connects to acm_authentication', JSON.stringify(dbStatus));

    // 2. Start Test HTTP Server
    console.log('\n--- 2. Starting Express Server on Port ' + TEST_PORT + ' ---');
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => {
        console.log(`Server listening at http://127.0.0.1:${TEST_PORT}`);
        resolve();
      });
    });
    assert(server && server.listening, 'Server is running and listening on port ' + TEST_PORT);

    // 3. Test Base Route
    console.log('\n--- 3. Testing Root Endpoint (GET /) ---');
    const rootRes = await makeRequest({ path: '/' });
    assert(rootRes.statusCode === 200, 'Root endpoint returns HTTP 200');
    assert(rootRes.body.success === true, 'Root endpoint returns success: true');

    // 4. Test GET /api/health (Database Connected)
    console.log('\n--- 4. Testing Health Check (GET /api/health) ---');
    const healthRes = await makeRequest({ path: '/api/health' });
    assert(healthRes.statusCode === 200, 'Health check returns HTTP 200');
    assert(healthRes.body.success === true, 'Health check body has success: true');
    assert(healthRes.body.message === 'ACM Backend is running', 'Health check message matches specification');
    assert(healthRes.body.database === 'connected', 'Health check database is "connected"');

    // 5. Test Helmet Security Headers
    console.log('\n--- 5. Testing Helmet Security Headers ---');
    assert(healthRes.headers['x-dns-prefetch-control'] !== undefined, 'Helmet header x-dns-prefetch-control present');
    assert(healthRes.headers['x-frame-options'] !== undefined, 'Helmet header x-frame-options present');
    assert(healthRes.headers['x-content-type-options'] === 'nosniff', 'Helmet header x-content-type-options is nosniff');

    // 6. Test Rate Limiter Headers
    console.log('\n--- 6. Testing Rate Limiter Headers ---');
    assert(healthRes.headers['ratelimit-limit'] !== undefined, 'RateLimit-Limit header present');
    assert(healthRes.headers['ratelimit-remaining'] !== undefined, 'RateLimit-Remaining header present');

    // 7. Test CORS Behavior
    console.log('\n--- 7. Testing CORS Validation ---');
    // Allowed origin
    const corsAllowed = await makeRequest({
      path: '/api/health',
      headers: { 'Origin': 'http://127.0.0.1:5500' }
    });
    assert(corsAllowed.headers['access-control-allow-origin'] === 'http://127.0.0.1:5500', 'CORS allows configured FRONTEND_URL (http://127.0.0.1:5500)');

    // Disallowed origin
    const corsBlocked = await makeRequest({
      path: '/api/health',
      headers: { 'Origin': 'http://unauthorized-evil-domain.com' }
    });
    assert(corsBlocked.statusCode === 500 && String(corsBlocked.body.message).includes('CORS'), 'CORS blocks unauthorized origin (http://unauthorized-evil-domain.com)');

    // 8. Test 404 Not Found Middleware
    console.log('\n--- 8. Testing 404 Handler ---');
    const notFoundRes = await makeRequest({ path: '/api/this-does-not-exist' });
    assert(notFoundRes.statusCode === 404, 'Non-existent route returns HTTP 404');
    assert(notFoundRes.body.success === false, '404 response has success: false');

    // 9. Test Centralized Error Handler Middleware
    console.log('\n--- 9. Testing Centralized Error Handler ---');
    const errorRes = await makeRequest({ path: '/api/test-error' });
    assert(errorRes.statusCode === 500, 'Handled exception returns HTTP 500');
    assert(errorRes.body.success === false, 'Error response has success: false');
    assert(errorRes.body.message === 'Test error for middleware verification', 'Error message formatted properly');

    // 10. Test Health Check Behavior when Database is Down / Disconnected
    console.log('\n--- 10. Testing Health Check with Simulated Database Disconnection ---');
    // Temporarily swap testConnection to simulate failure
    const dbModule = require('../config/database');
    const originalTestConnection = dbModule.testConnection;
    dbModule.testConnection = async () => ({
      connected: false,
      error: 'ECONNREFUSED: Connection refused at 127.0.0.1:3306',
      code: 'ECONNREFUSED'
    });

    const failedDbRes = await makeRequest({ path: '/api/health' });
    assert(failedDbRes.statusCode === 503, 'Health check returns HTTP 503 when DB is disconnected');
    assert(failedDbRes.body.success === false, 'Health check returns success: false when DB fails');
    assert(failedDbRes.body.database === 'disconnected', 'Health check returns database: "disconnected"');

    // Restore original function
    dbModule.testConnection = originalTestConnection;

  } catch (err) {
    console.error('Unexpected test runner error:', err);
    failed++;
  } finally {
    // Teardown
    if (server) {
      server.close();
    }
    await pool.end();
  }

  console.log('\n=============================================================================');
  console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('=============================================================================');

  if (failed === 0) {
    console.log('PHASE 2 ALL TESTS PASSED SUCCESSFULLY!\n');
    process.exit(0);
  } else {
    console.error(`PHASE 2 FAILED WITH ${failed} ERRORS.\n`);
    process.exit(1);
  }
}

runTests();

