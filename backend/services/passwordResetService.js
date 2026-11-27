/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PASSWORD RESET OTP SERVICE (PHASE 02.7 / BR-05)
 * Implements cryptographically random 6-digit OTP generation, HMAC hashing,
 * 5-min expiry, max 5 failed verify attempts, 60s resend cooldown, IP + email
 * rate limiting, zero user-enumeration, single-use reset tokens, and full
 * active session invalidation on password reset.
 * =============================================================================
 */

const crypto = require('crypto');
const { pool } = require('../config/database');
const { envConfig } = require('../config/env');
const { logAudit } = require('./auditService');
const authService = require('./authService');
const emailService = require('./emailService');
const { validatePasswordPolicy } = require('../utils/passwordValidator');
const { createServiceError } = require('../utils/serviceHelpers');

const RATE_WINDOW_MINUTES = 15;
const MAX_FORGOT_PER_EMAIL_WINDOW = 5;
const MAX_FORGOT_PER_IP_WINDOW = 20;
const MAX_VERIFY_PER_EMAIL_WINDOW = 15;
const MAX_VERIFY_PER_IP_WINDOW = 40;

const GENERIC_OTP_SENT_MESSAGE =
  'Jika alamat email terdaftar dan aktif, kode verifikasi OTP 6 digit telah dikirimkan ke email Anda.';

function normalizeEmail(rawEmail) {
  return String(rawEmail || '').trim().toLowerCase();
}

function hashEmailForLimit(normalizedEmail) {
  return crypto
    .createHmac('sha256', envConfig.otp.hmacSecret)
    .update(`email:${normalizedEmail}`)
    .digest('hex');
}

function computeOtpDigest(salt, otpCode) {
  return crypto
    .createHmac('sha256', envConfig.otp.hmacSecret)
    .update(`otp:${salt}:${otpCode}`)
    .digest('hex');
}

function hashResetToken(rawToken) {
  return crypto
    .createHmac('sha256', envConfig.otp.hmacSecret)
    .update(`reset:${rawToken}`)
    .digest('hex');
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function getRequestIp(req) {
  const raw = (req && (req.ip || (req.connection && req.connection.remoteAddress))) || '0.0.0.0';
  return String(raw).slice(0, 45);
}

async function checkAndRecordRateLimit({
  emailHash,
  requestIp,
  action,
  emailLimit,
  ipLimit,
  cooldownSeconds = 0
}) {
  // Enforce cooldown uniformly per emailHash (independent of user existence -> zero enumeration)
  if (cooldownSeconds > 0) {
    const [[recentRow]] = await pool.query(
      `SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS elapsed_sec
       FROM password_reset_rate_limits
       WHERE email_hash = ? AND action IN ('forgot', 'resend')
       ORDER BY id DESC
       LIMIT 1`,
      [emailHash]
    );
    if (recentRow && recentRow.elapsed_sec !== null && Number(recentRow.elapsed_sec) < cooldownSeconds) {
      const retryAfterSeconds = Math.max(1, cooldownSeconds - Number(recentRow.elapsed_sec));
      throw createServiceError(
        `Harap tunggu ${retryAfterSeconds} detik sebelum meminta kode OTP baru.`,
        429,
        'RESEND_COOLDOWN',
        null,
        { retryAfterSeconds }
      );
    }
  }

  const actionsGroup = action === 'verify' ? "('verify')" : "('forgot', 'resend')";

  const [[emailWindow]] = await pool.query(
    `SELECT COUNT(*) AS cnt
     FROM password_reset_rate_limits
     WHERE email_hash = ? AND action IN ${actionsGroup}
       AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
    [emailHash, RATE_WINDOW_MINUTES]
  );
  if (emailWindow && Number(emailWindow.cnt) >= emailLimit) {
    throw createServiceError(
      'Batas permintaan reset password untuk email ini tercapai. Silakan coba lagi setelah 15 menit.',
      429,
      'RATE_LIMIT_EXCEEDED'
    );
  }

  const [[ipWindow]] = await pool.query(
    `SELECT COUNT(*) AS cnt
     FROM password_reset_rate_limits
     WHERE request_ip = ? AND action IN ${actionsGroup}
       AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
    [requestIp, RATE_WINDOW_MINUTES]
  );
  if (ipWindow && Number(ipWindow.cnt) >= ipLimit) {
    throw createServiceError(
      'Terlalu banyak permintaan dari IP ini. Silakan coba beberapa saat lagi.',
      429,
      'RATE_LIMIT_EXCEEDED'
    );
  }

  await pool.query(
    `INSERT INTO password_reset_rate_limits (email_hash, request_ip, action)
     VALUES (?, ?, ?)`,
    [emailHash, requestIp, action]
  );
}

/**
 * Initiates or resends a 6-digit password reset OTP email without user enumeration.
 */
async function requestPasswordResetOtp({ email, action = 'forgot', req = null } = {}) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw createServiceError('Format alamat email tidak valid.', 400, 'VALIDATION_ERROR');
  }

  // Explicitly refuse fake delivery if SMTP is not configured
  if (!emailService.isSmtpConfigured()) {
    throw createServiceError(
      'Layanan pengiriman email OTP belum dikonfigurasi pada server. Hubungi Administrator untuk mengisi konfigurasi SMTP.',
      503,
      'SMTP_NOT_CONFIGURED'
    );
  }

  const requestIp = getRequestIp(req);
  const emailHash = hashEmailForLimit(cleanEmail);
  const cooldownSec = envConfig.otp.resendCooldownSeconds;
  const expirySec = envConfig.otp.expirySeconds;

  await checkAndRecordRateLimit({
    emailHash,
    requestIp,
    action: action === 'resend' ? 'resend' : 'forgot',
    emailLimit: MAX_FORGOT_PER_EMAIL_WINDOW,
    ipLimit: MAX_FORGOT_PER_IP_WINDOW,
    cooldownSeconds: cooldownSec
  });

  const [userRows] = await pool.query(
    `SELECT id, name, username, email, is_active
     FROM users
     WHERE LOWER(email) = ?
     LIMIT 1`,
    [cleanEmail]
  );

  const user = userRows[0] || null;
  if (!user || !Number(user.is_active)) {
    // Perform dummy HMAC work to equalize timing without leaking account status
    computeOtpDigest(crypto.randomBytes(16).toString('hex'), generateSixDigitOtp());
    return {
      message: GENERIC_OTP_SENT_MESSAGE,
      cooldownSeconds: cooldownSec,
      expiresInSeconds: expirySec
    };
  }

  const otpCode = generateSixDigitOtp();
  const otpSalt = crypto.randomBytes(16).toString('hex');
  const otpHash = computeOtpDigest(otpSalt, otpCode);
  const maxAttempts = envConfig.otp.maxAttempts;

  const conn = await pool.getConnection();
  let insertedOtpId = null;

  try {
    await conn.beginTransaction();

    // Invalidate all previous open OTP requests for this user
    await conn.query(
      `UPDATE password_reset_otps
       SET invalidated_at = NOW()
       WHERE user_id = ? AND used_at IS NULL AND invalidated_at IS NULL`,
      [user.id]
    );

    const [ins] = await conn.query(
      `INSERT INTO password_reset_otps
        (user_id, email, otp_hash, otp_salt, attempts, max_attempts,
         expires_at, last_sent_at, resend_available_at, request_ip)
       VALUES (?, ?, ?, ?, 0, ?,
         DATE_ADD(NOW(), INTERVAL ? SECOND),
         NOW(),
         DATE_ADD(NOW(), INTERVAL ? SECOND),
         ?)`,
      [user.id, user.email, otpHash, otpSalt, maxAttempts, expirySec, cooldownSec, requestIp]
    );
    insertedOtpId = ins.insertId;

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  try {
    await emailService.sendPasswordResetOtpEmail({
      toEmail: user.email,
      recipientName: user.name || user.username,
      otpCode,
      expiresInSeconds: expirySec
    });
  } catch (mailErr) {
    // Roll back usability of undelivered OTP if SMTP fails mid-send
    if (insertedOtpId) {
      await pool.query(
        'UPDATE password_reset_otps SET invalidated_at = NOW() WHERE id = ?',
        [insertedOtpId]
      );
    }
    throw createServiceError(
      'Gagal mengirim email OTP melalui server SMTP. Periksa konfigurasi email server.',
      502,
      'EMAIL_DELIVERY_FAILED'
    );
  }

  await logAudit({
    actorId: null,
    targetUserId: user.id,
    entityType: 'users',
    entityId: user.id,
    action: action === 'resend' ? 'PASSWORD_RESET_OTP_RESENT' : 'PASSWORD_RESET_OTP_REQUESTED',
    details: { email_hash: emailHash },
    req
  });

  return {
    message: GENERIC_OTP_SENT_MESSAGE,
    cooldownSeconds: cooldownSec,
    expiresInSeconds: expirySec
  };
}

/**
 * Verifies a 6-digit OTP code, increments attempt counter, enforces max attempts,
 * invalidates OTP reuse, and issues a single-use password reset token.
 */
async function verifyResetOtp({ email, otp, req = null } = {}) {
  const cleanEmail = normalizeEmail(email);
  const cleanOtp = String(otp || '').trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw createServiceError('Format alamat email tidak valid.', 400, 'VALIDATION_ERROR');
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw createServiceError('Kode OTP wajib terdiri dari tepat 6 digit angka.', 400, 'VALIDATION_ERROR');
  }

  const requestIp = getRequestIp(req);
  const emailHash = hashEmailForLimit(cleanEmail);

  await checkAndRecordRateLimit({
    emailHash,
    requestIp,
    action: 'verify',
    emailLimit: MAX_VERIFY_PER_EMAIL_WINDOW,
    ipLimit: MAX_VERIFY_PER_IP_WINDOW,
    cooldownSeconds: 0
  });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT id, user_id, otp_hash, otp_salt, attempts, max_attempts,
              expires_at, verified_at, used_at, invalidated_at,
              (expires_at <= NOW()) AS is_expired
       FROM password_reset_otps
       WHERE LOWER(email) = ?
         AND used_at IS NULL
         AND invalidated_at IS NULL
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [cleanEmail]
    );

    const record = rows[0] || null;

    if (!record || record.verified_at !== null) {
      // Constant-time equalization before failing uniformly
      computeOtpDigest(crypto.randomBytes(16).toString('hex'), cleanOtp);
      await conn.commit();
      throw createServiceError('Kode OTP tidak valid atau sudah kedaluwarsa.', 400, 'INVALID_OR_EXPIRED_OTP');
    }

    if (Number(record.is_expired) === 1) {
      await conn.query('UPDATE password_reset_otps SET invalidated_at = NOW() WHERE id = ?', [record.id]);
      await conn.commit();
      throw createServiceError(
        'Kode OTP sudah kedaluwarsa. Silakan minta kode verifikasi baru.',
        400,
        'OTP_EXPIRED'
      );
    }

    if (Number(record.attempts) >= Number(record.max_attempts)) {
      await conn.query('UPDATE password_reset_otps SET invalidated_at = NOW() WHERE id = ?', [record.id]);
      await conn.commit();
      throw createServiceError(
        'Batas maksimal percobaan verifikasi OTP terlampaui. Silakan minta kode OTP baru.',
        429,
        'OTP_MAX_ATTEMPTS_EXCEEDED'
      );
    }

    const expectedHex = record.otp_hash;
    const actualHex = computeOtpDigest(record.otp_salt, cleanOtp);
    const isMatch =
      expectedHex.length === actualHex.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(actualHex, 'hex'));

    const nextAttempts = Number(record.attempts) + 1;

    if (!isMatch) {
      const exhausted = nextAttempts >= Number(record.max_attempts);
      await conn.query(
        `UPDATE password_reset_otps
         SET attempts = ?,
             invalidated_at = ${exhausted ? 'NOW()' : 'NULL'}
         WHERE id = ?`,
        [nextAttempts, record.id]
      );
      await conn.commit();

      if (exhausted) {
        throw createServiceError(
          'Kode OTP salah terlalu banyak kali (5/5). Silakan minta kode verifikasi baru.',
          429,
          'OTP_MAX_ATTEMPTS_EXCEEDED'
        );
      }

      const remaining = Number(record.max_attempts) - nextAttempts;
      throw createServiceError(
        `Kode OTP salah. Sisa percobaan: ${remaining} kali.`,
        400,
        'INVALID_OTP',
        null,
        { remainingAttempts: remaining }
      );
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenHash = hashResetToken(resetToken);
    const tokenExpirySec = envConfig.otp.resetTokenExpirySeconds;

    await conn.query(
      `UPDATE password_reset_otps
       SET attempts = ?,
           verified_at = NOW(),
           reset_token_hash = ?,
           reset_token_expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND)
       WHERE id = ?`,
      [nextAttempts, resetTokenHash, tokenExpirySec, record.id]
    );

    await conn.commit();

    return {
      verified: true,
      resetToken,
      expiresInSeconds: tokenExpirySec
    };
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_rollbackErr) {}
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Completes password reset using the single-use verified token, enforces strong
 * password policy, hashes with bcrypt, invalidates all existing sessions, and
 * records audit trail.
 */
async function resetPasswordWithToken({ resetToken, newPassword, confirmPassword, req = null } = {}) {
  const cleanToken = String(resetToken || '').trim();
  const nextPassword = typeof newPassword === 'string' ? newPassword : '';
  const confirm = typeof confirmPassword === 'string' ? confirmPassword : '';

  if (!cleanToken) {
    throw createServiceError(
      'Token verifikasi reset password hilang atau tidak valid.',
      400,
      'INVALID_RESET_TOKEN'
    );
  }
  if (!nextPassword || !confirm) {
    throw createServiceError('Password baru dan konfirmasi password wajib diisi.', 400, 'VALIDATION_ERROR');
  }
  if (nextPassword !== confirm) {
    throw createServiceError('Konfirmasi password tidak cocok.', 400, 'PASSWORD_MISMATCH');
  }

  const tokenHash = hashResetToken(cleanToken);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [otpRows] = await conn.query(
      `SELECT id, user_id, email, verified_at, used_at, invalidated_at,
              (reset_token_expires_at <= NOW()) AS token_expired
       FROM password_reset_otps
       WHERE reset_token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    const otpRow = otpRows[0] || null;
    if (
      !otpRow ||
      !otpRow.verified_at ||
      otpRow.used_at !== null ||
      otpRow.invalidated_at !== null ||
      Number(otpRow.token_expired) === 1
    ) {
      throw createServiceError(
        'Sesi verifikasi reset password tidak valid, sudah digunakan, atau kedaluwarsa.',
        400,
        'INVALID_OR_EXPIRED_RESET_TOKEN'
      );
    }

    const [userRows] = await conn.query(
      `SELECT id, name, username, email, password, is_active
       FROM users
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [otpRow.user_id]
    );
    const user = userRows[0] || null;
    if (!user || !Number(user.is_active)) {
      throw createServiceError(
        'Akun pengguna tidak aktif atau tidak ditemukan.',
        400,
        'ACCOUNT_INACTIVE'
      );
    }

    const policy = validatePasswordPolicy(nextPassword, {
      username: user.username,
      fullName: user.name,
      email: user.email
    });
    if (!policy.valid) {
      throw createServiceError(policy.message, 400, 'WEAK_PASSWORD', policy.errors);
    }

    const isSameAsOld = await authService.verifyPassword(nextPassword, user.password);
    if (isSameAsOld) {
      throw createServiceError(
        'Password baru tidak boleh sama dengan password lama Anda.',
        400,
        'SAME_AS_CURRENT_PASSWORD'
      );
    }

    const newHash = await authService.hashPassword(nextPassword);

    await conn.query(
      `UPDATE users
       SET password = ?,
           must_change_password = 0,
           password_changed_at = NOW(),
           updated_by = ?
       WHERE id = ?`,
      [newHash, user.id, user.id]
    );

    await conn.query(
      `UPDATE password_reset_otps
       SET used_at = NOW()
       WHERE id = ?`,
      [otpRow.id]
    );

    // Invalidate all other unused OTP rows for this user
    await conn.query(
      `UPDATE password_reset_otps
       SET invalidated_at = NOW()
       WHERE user_id = ? AND id <> ? AND used_at IS NULL AND invalidated_at IS NULL`,
      [user.id, otpRow.id]
    );

    // Kill all active user sessions immediately across browsers/devices
    await authService.invalidateUserSessions(user.id, { connection: conn });

    await logAudit({
      actorId: user.id,
      targetUserId: user.id,
      entityType: 'users',
      entityId: user.id,
      action: 'PASSWORD_RESET_BY_OTP',
      details: {
        email_hash: hashEmailForLimit(normalizeEmail(user.email)),
        sessionsInvalidated: true
      },
      req,
      connection: conn
    });

    await conn.commit();

    return {
      message: 'Password berhasil diperbarui. Silakan login kembali menggunakan password baru Anda.'
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  requestPasswordResetOtp,
  verifyResetOtp,
  resetPasswordWithToken,
  // Exported for clean hashing checks if needed
  hashEmailForLimit
};
