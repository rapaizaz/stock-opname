/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ENVIRONMENT CONFIGURATION
 * Centralizes and validates environment variables without logging secrets.
 * =============================================================================
 */

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
 
function parsePositiveInt(rawValue, fallback) {
  const parsed = parseInt(rawValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const SESSION_SECRET = process.env.SESSION_SECRET || 'acm_dev_fallback_secret_change_me';

const envConfig = {
  port: parsePositiveInt(process.env.PORT, 3000),
  nodeEnv: NODE_ENV,
  isProduction: NODE_ENV === 'production',
  isTest: NODE_ENV === 'test',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parsePositiveInt(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME || 'acm_authentication',
    connectionLimit: parsePositiveInt(process.env.DB_CONNECTION_LIMIT, 10)
  },
  cors: {
    frontendUrl: process.env.FRONTEND_URL || 'http://127.0.0.1:5500'
  },
  session: {
    name: process.env.SESSION_NAME || 'acm_sid',
    secret: SESSION_SECRET,
    hasCustomSecret: Boolean(
      process.env.SESSION_SECRET &&
      !process.env.SESSION_SECRET.includes('change_this')
    )
  },
  rateLimit: {
    windowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    maxRequests: parsePositiveInt(process.env.RATE_LIMIT_MAX, 300)
  },
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: parsePositiveInt(process.env.SMTP_PORT, 587),
    secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
    from: (process.env.SMTP_FROM || process.env.SMTP_USER || 'O-Stock ACM <no-reply@adityacreatives.co.id>').trim()
  },
  otp: {
    hmacSecret:
      process.env.OTP_HMAC_SECRET ||
      crypto.createHmac('sha256', SESSION_SECRET).update('o-stock-otp-hmac-v1').digest('hex'),
    expirySeconds: Math.min(300, parsePositiveInt(process.env.OTP_EXPIRY_SECONDS, 300)),
    resendCooldownSeconds: Math.max(60, parsePositiveInt(process.env.OTP_RESEND_COOLDOWN_SECONDS, 60)),
    maxAttempts: Math.min(5, parsePositiveInt(process.env.OTP_MAX_ATTEMPTS, 5)),
    resetTokenExpirySeconds: parsePositiveInt(process.env.OTP_RESET_TOKEN_EXPIRY_SECONDS, 600)
  }
};

/**
 * Returns a non-sensitive configuration summary safe for startup diagnostics.
 */
function getSafeConfigSummary() {
  return {
    port: envConfig.port,
    nodeEnv: envConfig.nodeEnv,
    dbHost: envConfig.db.host,
    dbPort: envConfig.db.port,
    dbName: envConfig.db.name,
    frontendOrigin: envConfig.cors.frontendUrl,
    sessionCookieName: envConfig.session.name,
    sessionSecretConfigured: envConfig.session.hasCustomSecret,
    smtpConfigured: Boolean(envConfig.smtp.host && envConfig.smtp.user && envConfig.smtp.pass)
  };
}

module.exports = {
  envConfig,
  getSafeConfigSummary
};

