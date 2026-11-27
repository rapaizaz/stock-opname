/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ACCOUNT PROFILE SERVICE
 * Handles own-profile retrieval, safe edits, email verification, avatar upload,
 * password change with session invalidation, active sessions, activities, and
 * persisted per-user preferences using real MySQL data only.
 * =============================================================================
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool } = require('../config/database');
const { envConfig } = require('../config/env');
const authService = require('./authService');
const emailService = require('./emailService');
const { logAudit, extractRequestMetadata } = require('./auditService');
const { validatePasswordPolicy } = require('../utils/passwordValidator');
const { createServiceError, parsePagination } = require('../utils/serviceHelpers');

const AVATAR_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'avatars');
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const EMAIL_VERIFY_EXPIRY_SECONDS = 600;
const SESSION_TOUCH_INTERVAL_MS = 60 * 1000;

const ALLOWED_DATE_FORMATS = new Set(['DD_MMM_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD']);
const ALLOWED_ROWS_PER_PAGE = new Set([10, 15, 20, 50]);

const DEFAULT_PREFERENCES = Object.freeze({
  date_format: 'DD_MMM_YYYY',
  rows_per_page: 10,
  in_app_notifications: true
});

const ACTION_CATEGORY_MAP = {
  LOGIN_SUCCESS: { category: 'auth', label: 'Login Sistem', status: 'Berhasil' },
  LOGIN_TEMP_PASSWORD_REQUIRED: { category: 'auth', label: 'Login Password Sementara', status: 'Menunggu' },
  LOGIN_FAILED: { category: 'auth', label: 'Percobaan Login Gagal', status: 'Gagal' },
  LOGIN_BLOCKED_INACTIVE: { category: 'auth', label: 'Login Ditolak (Nonaktif)', status: 'Gagal' },
  USER_LOGOUT: { category: 'auth', label: 'Logout Sistem', status: 'Berhasil' },
  TEMP_PASSWORD_CHANGED: { category: 'auth', label: 'Ganti Password Pertama', status: 'Berhasil' },
  TEMP_PASSWORD_CHANGE_FAILED: { category: 'auth', label: 'Gagal Ganti Password Pertama', status: 'Gagal' },
  PASSWORD_RESET_OTP_REQUESTED: { category: 'auth', label: 'Permintaan OTP Reset Password', status: 'Berhasil' },
  PASSWORD_RESET_OTP_RESENT: { category: 'auth', label: 'Kirim Ulang OTP Reset Password', status: 'Berhasil' },
  PASSWORD_RESET_BY_OTP: { category: 'auth', label: 'Reset Password via OTP', status: 'Berhasil' },
  SESSION_REVOKED: { category: 'auth', label: 'Akhiri Sesi Perangkat', status: 'Berhasil' },

  PROFILE_UPDATED: { category: 'profile', label: 'Perbarui Profil', status: 'Berhasil' },
  PROFILE_EMAIL_VERIFICATION_REQUESTED: { category: 'profile', label: 'Permintaan Verifikasi Email', status: 'Menunggu' },
  PROFILE_EMAIL_UPDATED: { category: 'profile', label: 'Verifikasi & Ubah Email', status: 'Berhasil' },
  PROFILE_AVATAR_UPDATED: { category: 'profile', label: 'Perbarui Foto Profil', status: 'Berhasil' },
  PROFILE_AVATAR_REMOVED: { category: 'profile', label: 'Hapus Foto Profil', status: 'Berhasil' },
  PROFILE_PASSWORD_CHANGED: { category: 'profile', label: 'Ubah Password Akun', status: 'Berhasil' },
  PROFILE_PASSWORD_CHANGE_FAILED: { category: 'profile', label: 'Gagal Ubah Password', status: 'Gagal' },
  PROFILE_PREFERENCES_UPDATED: { category: 'profile', label: 'Perbarui Preferensi', status: 'Berhasil' },

  OPNAME_DRAFT_CREATED: { category: 'opname', label: 'Buat Draft Stock Opname', status: 'Berhasil' },
  OPNAME_PHYSICAL_COUNTS_RECORDED: { category: 'opname', label: 'Input Hitung Fisik Opname', status: 'Berhasil' },
  OPNAME_SUBMITTED_FOR_APPROVAL: { category: 'opname', label: 'Ajukan Persetujuan Opname', status: 'Berhasil' },
  OPNAME_APPROVED: { category: 'opname', label: 'Setujui Stock Opname', status: 'Berhasil' },
  OPNAME_REJECTED: { category: 'opname', label: 'Tolak Stock Opname', status: 'Info' },

  ITEM_CREATED: { category: 'items', label: 'Tambah Data Barang', status: 'Berhasil' },
  ITEM_UPDATED: { category: 'items', label: 'Ubah Data Barang', status: 'Berhasil' },
  ITEM_ARCHIVED: { category: 'items', label: 'Arsipkan Barang', status: 'Info' },
  ITEM_RESTORED: { category: 'items', label: 'Pulihkan Barang', status: 'Berhasil' },
  ITEMS_EXCEL_IMPORTED: { category: 'items', label: 'Impor Excel Data Barang', status: 'Berhasil' },
  INVENTORY_BALANCE_ADJUSTED: { category: 'items', label: 'Penyesuaian Saldo Stok', status: 'Berhasil' },

  WAREHOUSE_CREATED: { category: 'warehouses', label: 'Tambah Gudang', status: 'Berhasil' },
  WAREHOUSE_UPDATED: { category: 'warehouses', label: 'Ubah Data Gudang', status: 'Berhasil' },
  WAREHOUSE_AREA_CREATED: { category: 'warehouses', label: 'Tambah Area / Rak', status: 'Berhasil' },
  WAREHOUSE_AREA_UPDATED: { category: 'warehouses', label: 'Ubah Area / Rak', status: 'Berhasil' },

  USER_CREATED: { category: 'users', label: 'Tambah Pengguna', status: 'Berhasil' },
  USER_UPDATED: { category: 'users', label: 'Ubah Data Pengguna', status: 'Berhasil' },
  USER_UPDATED_TEMP_PASSWORD_RESET: { category: 'users', label: 'Reset Password Sementara', status: 'Berhasil' },
  USER_ACTIVATED: { category: 'users', label: 'Aktifkan Pengguna', status: 'Berhasil' },
  USER_DEACTIVATED: { category: 'users', label: 'Nonaktifkan Pengguna', status: 'Info' }
};

function ensureAvatarUploadDir() {
  fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
}

function isSafeAvatarFilename(filename) {
  if (!filename || typeof filename !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(
    filename
  );
}

function resolveSafeAvatarPath(filename) {
  if (!isSafeAvatarFilename(filename)) return null;
  const resolved = path.resolve(AVATAR_UPLOAD_DIR, filename);
  if (!resolved.startsWith(AVATAR_UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function deleteAvatarFileSafe(filename) {
  const targetPath = resolveSafeAvatarPath(filename);
  if (!targetPath) return;
  try {
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  } catch (_err) {
    // Non-fatal cleanup
  }
}

/**
 * Extracts honest OS and browser summary from raw User-Agent header.
 * Returns null if no real User-Agent exists so the UI shows "Belum tersedia".
 */
function parseUserAgentSummary(rawUa) {
  if (!rawUa || typeof rawUa !== 'string') return null;
  const ua = rawUa.trim();
  if (!ua) return null;

  let os = null;
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux|X11/i.test(ua)) os = 'Linux';

  let browser = null;
  const edgMatch = ua.match(/Edg(?:A|iOS)?\/(\d+(?:\.\d+)?)/i);
  const oprMatch = ua.match(/(?:OPR|Opera)\/(\d+(?:\.\d+)?)/i);
  const headlessMatch = ua.match(/HeadlessChrome\/(\d+(?:\.\d+)?)/i);
  const chromeMatch = ua.match(/(?:Chrome|CriOS)\/(\d+(?:\.\d+)?)/i);
  const firefoxMatch = ua.match(/(?:Firefox|FxiOS)\/(\d+(?:\.\d+)?)/i);
  const safariMatch = ua.match(/Version\/(\d+(?:\.\d+)?).*Safari\//i);

  if (edgMatch) browser = `Edge ${edgMatch[1]}`;
  else if (oprMatch) browser = `Opera ${oprMatch[1]}`;
  else if (headlessMatch) browser = `Chrome ${headlessMatch[1]}`;
  else if (chromeMatch && !/Chromium/i.test(ua)) browser = `Chrome ${chromeMatch[1]}`;
  else if (firefoxMatch) browser = `Firefox ${firefoxMatch[1]}`;
  else if (safariMatch) browser = `Safari ${safariMatch[1]}`;
  else if (/curl\/[\d.]+/i.test(ua)) browser = ua.match(/(curl\/[\d.]+)/i)[1];
  else if (/node|undici/i.test(ua)) browser = 'Node.js Client';

  if (os && browser) return `${os} • ${browser}`;
  if (browser) return browser;
  if (os) return os;
  return ua.slice(0, 64);
}

function computeSessionTokenId(rawSessionId) {
  return crypto
    .createHmac('sha256', envConfig.otp.hmacSecret)
    .update(`sid:${String(rawSessionId || '')}`)
    .digest('hex')
    .slice(0, 32);
}

function computeEmailOtpDigest(salt, otpCode) {
  return crypto
    .createHmac('sha256', envConfig.otp.hmacSecret)
    .update(`email-change:${salt}:${otpCode}`)
    .digest('hex');
}

function resolveWarehouseAssignment(userRow) {
  const role = String(userRow.role || '').toLowerCase();
  if (userRow.area_gudang && String(userRow.area_gudang).trim()) {
    return String(userRow.area_gudang).trim();
  }
  if (role === 'admin' || role === 'pimpinan') {
    return 'Seluruh Gudang';
  }
  return 'Belum tersedia';
}

function resolveAvatarUrl(userRow) {
  if (!userRow || !isSafeAvatarFilename(userRow.avatar_filename)) {
    return null;
  }
  const safeFilePath = resolveSafeAvatarPath(userRow.avatar_filename);
  if (!safeFilePath || !fs.existsSync(safeFilePath)) {
    return null;
  }
  const version = userRow.avatar_updated_at
    ? new Date(userRow.avatar_updated_at).getTime()
    : Date.now();
  return `/api/profile/avatar?v=${version}`;
}

async function getUserPreferences(userId, executor = pool) {
  const [rows] = await executor.query(
    `SELECT date_format, rows_per_page, in_app_notifications, updated_at
     FROM user_preferences
     WHERE user_id = ?
     LIMIT 1`,
    [userId]
  );

  if (rows.length === 0) {
    return { ...DEFAULT_PREFERENCES };
  }

  const row = rows[0];
  return {
    date_format: ALLOWED_DATE_FORMATS.has(row.date_format) ? row.date_format : DEFAULT_PREFERENCES.date_format,
    rows_per_page: ALLOWED_ROWS_PER_PAGE.has(Number(row.rows_per_page))
      ? Number(row.rows_per_page)
      : DEFAULT_PREFERENCES.rows_per_page,
    in_app_notifications: Boolean(Number(row.in_app_notifications))
  };
}

/**
 * Records real login timestamp, IP, and User-Agent onto session metadata & users table.
 */
async function recordLoginSessionMetadata(req, userId) {
  const { ipAddress, userAgent } = extractRequestMetadata(req);
  const nowIso = new Date().toISOString();

  if (req && req.session) {
    req.session.meta = {
      loginAt: nowIso,
      lastActiveAt: nowIso,
      ipAddress: ipAddress || null,
      userAgent: userAgent || null
    };
  }

  try {
    await pool.query(
      `UPDATE users
       SET last_login_at = NOW(), last_login_ip = ?, last_login_user_agent = ?
       WHERE id = ?`,
      [ipAddress, userAgent, userId]
    );
  } catch (_err) {
    // Keep login resilient if schema column check lags in partial environments
  }
}

/**
 * Throttled real-time update of session lastActiveAt when live session executes API calls.
 */
function touchSessionActivity(req) {
  if (!req || !req.session || !req.session.user) return;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const meta = req.session.meta && typeof req.session.meta === 'object' ? req.session.meta : {};
  const lastMs = meta.lastActiveAt ? Date.parse(meta.lastActiveAt) : 0;

  if (!meta.loginAt || !lastMs || nowMs - lastMs >= SESSION_TOUCH_INTERVAL_MS) {
    const { ipAddress, userAgent } = extractRequestMetadata(req);
    req.session.meta = {
      loginAt: meta.loginAt || nowIso,
      lastActiveAt: nowIso,
      ipAddress: ipAddress || meta.ipAddress || null,
      userAgent: userAgent || meta.userAgent || null
    };
  }
}

async function getPendingEmailChange(userId) {
  const [rows] = await pool.query(
    `SELECT id, new_email, expires_at, created_at
     FROM email_change_requests
     WHERE user_id = ?
       AND verified_at IS NULL
       AND invalidated_at IS NULL
       AND expires_at > NOW()
     ORDER BY id DESC
     LIMIT 1`,
    [userId]
  );
  if (rows.length === 0) return null;
  return {
    pendingEmail: rows[0].new_email,
    expiresAt: rows[0].expires_at,
    createdAt: rows[0].created_at
  };
}

async function getProfile(userId, sessionMeta = null) {
  const [rows] = await pool.query(
    `SELECT id, name, username, email, role, area_gudang,
            avatar_filename, avatar_mime, avatar_updated_at,
            last_login_at, last_login_ip, last_login_user_agent,
            is_active, must_change_password, password_changed_at,
            created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [userId]
  );

  if (rows.length === 0) {
    throw createServiceError('Akun pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  const row = rows[0];
  let lastLoginAt = row.last_login_at || null;
  let lastLoginRawUa = row.last_login_user_agent || null;

  // Honest fallback from real LOGIN_SUCCESS audit trail when last_login_* not yet populated
  if (!lastLoginAt || !lastLoginRawUa) {
    const [loginRows] = await pool.query(
      `SELECT created_at, user_agent
       FROM audit_logs
       WHERE actor_id = ? AND action = 'LOGIN_SUCCESS'
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [userId]
    );
    if (loginRows.length > 0) {
      if (!lastLoginAt) lastLoginAt = loginRows[0].created_at;
      if (!lastLoginRawUa) lastLoginRawUa = loginRows[0].user_agent;
    }
  }

  if (!lastLoginRawUa && sessionMeta && sessionMeta.userAgent) {
    lastLoginRawUa = sessionMeta.userAgent;
  }

  const [preferences, pendingEmailChange] = await Promise.all([
    getUserPreferences(userId),
    getPendingEmailChange(userId)
  ]);

  const smtpConfigured = emailService.isSmtpConfigured();

  return {
    user: {
      id: row.id,
      name: row.name,
      username: row.username,
      email: row.email,
      role: String(row.role || '').toLowerCase(),
      area_gudang: row.area_gudang || null,
      warehouse_assignment: resolveWarehouseAssignment(row),
      company: 'PT Aditya Creatives Manufacturing',
      is_active: Boolean(Number(row.is_active)),
      must_change_password: Boolean(Number(row.must_change_password)),
      password_changed_at: row.password_changed_at || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      avatar_url: resolveAvatarUrl(row),
      last_login_at: lastLoginAt,
      last_login_device: parseUserAgentSummary(lastLoginRawUa),
      pending_email: pendingEmailChange ? pendingEmailChange.pendingEmail : null,
      pending_email_expires_at: pendingEmailChange ? pendingEmailChange.expiresAt : null
    },
    preferences,
    capabilities: {
      smtpConfigured,
      emailVerificationRequired: smtpConfigured,
      avatarUploadEnabled: true,
      maxAvatarBytes: MAX_AVATAR_BYTES,
      allowedAvatarMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      roleEditable: false,
      usernameEditable: false
    }
  };
}

async function updateOwnProfile(userId, { name, email, currentPassword = '' }, req) {
  const dbUser = await authService.findUserWithPasswordById(userId);
  if (!dbUser || !Number(dbUser.is_active)) {
    throw createServiceError('Akun Anda tidak aktif atau tidak ditemukan.', 401, 'ACCOUNT_INACTIVE');
  }

  const cleanName = typeof name === 'string' ? name.trim() : dbUser.name;
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : dbUser.email.toLowerCase();
  const currentEmail = String(dbUser.email || '').trim().toLowerCase();
  const isEmailChanged = cleanEmail !== currentEmail;

  if (isEmailChanged) {
    const [dups] = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1',
      [cleanEmail, userId]
    );
    if (dups.length > 0) {
      throw createServiceError(
        'Email tersebut sudah digunakan oleh pengguna lain.',
        409,
        'EMAIL_ALREADY_EXISTS'
      );
    }

    if (!currentPassword || typeof currentPassword !== 'string') {
      throw createServiceError(
        'Masukkan password saat ini untuk mengonfirmasi perubahan alamat email login.',
        400,
        'CURRENT_PASSWORD_REQUIRED'
      );
    }

    const isPwdOk = await authService.verifyPassword(currentPassword, dbUser.password);
    if (!isPwdOk) {
      throw createServiceError('Password saat ini yang Anda masukkan salah.', 400, 'INVALID_CURRENT_PASSWORD');
    }
  }

  const smtpConfigured = emailService.isSmtpConfigured();

  // Case 1: Email changed AND SMTP verification service is available -> require OTP verification
  if (isEmailChanged && smtpConfigured) {
    const connection = await pool.getConnection();
    let otpCode;
    try {
      await connection.beginTransaction();

      if (cleanName !== dbUser.name) {
        await connection.query(
          'UPDATE users SET name = ?, updated_by = ? WHERE id = ?',
          [cleanName, userId, userId]
        );
      }

      await connection.query(
        `UPDATE email_change_requests
         SET invalidated_at = NOW()
         WHERE user_id = ? AND verified_at IS NULL AND invalidated_at IS NULL`,
        [userId]
      );

      otpCode = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = computeEmailOtpDigest(salt, otpCode);
      const { ipAddress } = extractRequestMetadata(req);

      await connection.query(
        `INSERT INTO email_change_requests
         (user_id, new_email, otp_hash, otp_salt, expires_at, request_ip)
         VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), ?)`,
        [userId, cleanEmail, otpHash, salt, EMAIL_VERIFY_EXPIRY_SECONDS, ipAddress]
      );

      await logAudit({
        actorId: userId,
        targetUserId: userId,
        action: 'PROFILE_EMAIL_VERIFICATION_REQUESTED',
        details: {
          nameUpdated: cleanName !== dbUser.name,
          oldEmail: currentEmail,
          pendingEmail: cleanEmail
        },
        req,
        connection
      });

      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    await emailService.sendEmailChangeVerificationEmail({
      toEmail: cleanEmail,
      recipientName: cleanName,
      otpCode,
      expiresInSeconds: EMAIL_VERIFY_EXPIRY_SECONDS
    });

    if (req && req.session && req.session.user) {
      req.session.user.name = cleanName;
    }

    const updated = await getProfile(userId, req && req.session ? req.session.meta : null);
    return {
      requiresEmailVerification: true,
      pendingEmail: cleanEmail,
      message: `Kode verifikasi 6 digit telah dikirim ke ${cleanEmail}. Verifikasi email baru untuk menyelesaikan perubahan email.`,
      ...updated
    };
  }

  // Case 2: Name-only update, OR Email update with password re-auth when SMTP is absent
  await pool.query(
    `UPDATE users SET name = ?, email = ?, updated_by = ? WHERE id = ?`,
    [cleanName, cleanEmail, userId, userId]
  );

  if (req && req.session && req.session.user) {
    req.session.user.name = cleanName;
    req.session.user.email = cleanEmail;
  }

  await logAudit({
    actorId: userId,
    targetUserId: userId,
    action: 'PROFILE_UPDATED',
    details: {
      nameChanged: cleanName !== dbUser.name,
      emailChanged: isEmailChanged,
      ...(isEmailChanged
        ? { oldEmail: currentEmail, newEmail: cleanEmail, emailVerificationMode: 'direct_reauth_no_smtp' }
        : {})
    },
    req
  });

  const updated = await getProfile(userId, req && req.session ? req.session.meta : null);
  return {
    requiresEmailVerification: false,
    message: isEmailChanged
      ? 'Informasi profil dan email login berhasil diperbarui.'
      : 'Informasi pribadi berhasil diperbarui.',
    ...updated
  };
}

async function verifyEmailChangeOtp(userId, otpCode, req) {
  const cleanOtp = String(otpCode || '').trim();
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw createServiceError('Kode verifikasi wajib terdiri dari 6 digit angka.', 400, 'INVALID_OTP_FORMAT');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT id, new_email, otp_hash, otp_salt, attempt_count, max_attempts, expires_at
       FROM email_change_requests
       WHERE user_id = ?
         AND verified_at IS NULL
         AND invalidated_at IS NULL
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [userId]
    );

    if (rows.length === 0) {
      throw createServiceError(
        'Tidak ada permintaan perubahan email yang aktif.',
        404,
        'EMAIL_CHANGE_NOT_FOUND'
      );
    }

    const reqRow = rows[0];
    if (new Date(reqRow.expires_at).getTime() <= Date.now()) {
      await connection.query('UPDATE email_change_requests SET invalidated_at = NOW() WHERE id = ?', [reqRow.id]);
      await connection.commit();
      throw createServiceError(
        'Kode verifikasi email sudah kedaluwarsa. Ajukan ulang perubahan email.',
        400,
        'OTP_EXPIRED'
      );
    }

    if (Number(reqRow.attempt_count) >= Number(reqRow.max_attempts)) {
      await connection.query('UPDATE email_change_requests SET invalidated_at = NOW() WHERE id = ?', [reqRow.id]);
      await connection.commit();
      throw createServiceError(
        'Batas percobaan verifikasi email telah terlampaui.',
        429,
        'OTP_ATTEMPTS_EXCEEDED'
      );
    }

    const expectedHex = computeEmailOtpDigest(reqRow.otp_salt, cleanOtp);
    const bufA = Buffer.from(reqRow.otp_hash, 'hex');
    const bufB = Buffer.from(expectedHex, 'hex');
    const isMatch = bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);

    if (!isMatch) {
      const nextAttempts = Number(reqRow.attempt_count) + 1;
      const shouldInvalidate = nextAttempts >= Number(reqRow.max_attempts);
      await connection.query(
        `UPDATE email_change_requests
         SET attempt_count = ?, invalidated_at = ?
         WHERE id = ?`,
        [nextAttempts, shouldInvalidate ? new Date() : null, reqRow.id]
      );
      await connection.commit();
      throw createServiceError('Kode verifikasi email tidak sesuai.', 400, 'OTP_INVALID');
    }

    const [dups] = await connection.query(
      'SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1',
      [reqRow.new_email, userId]
    );
    if (dups.length > 0) {
      await connection.query('UPDATE email_change_requests SET invalidated_at = NOW() WHERE id = ?', [reqRow.id]);
      await connection.commit();
      throw createServiceError(
        'Email tujuan sudah digunakan oleh akun lain.',
        409,
        'EMAIL_ALREADY_EXISTS'
      );
    }

    await connection.query(
      'UPDATE users SET email = ?, updated_by = ? WHERE id = ?',
      [reqRow.new_email, userId, userId]
    );

    await connection.query(
      'UPDATE email_change_requests SET verified_at = NOW() WHERE id = ?',
      [reqRow.id]
    );

    await logAudit({
      actorId: userId,
      targetUserId: userId,
      action: 'PROFILE_EMAIL_UPDATED',
      details: { newEmail: reqRow.new_email, verifiedViaOtp: true },
      req,
      connection
    });

    await connection.commit();

    if (req && req.session && req.session.user) {
      req.session.user.email = reqRow.new_email;
    }
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_rbErr) {
      // Ignore rollback error if already committed
    }
    throw err;
  } finally {
    connection.release();
  }

  return getProfile(userId, req && req.session ? req.session.meta : null);
}

async function cancelPendingEmailChange(userId) {
  await pool.query(
    `UPDATE email_change_requests
     SET invalidated_at = NOW()
     WHERE user_id = ? AND verified_at IS NULL AND invalidated_at IS NULL`,
    [userId]
  );
  return getProfile(userId);
}

/**
 * Inspects leading bytes to verify authentic PNG/JPEG/WebP and block SVGs/scripts.
 */
function inspectImageBuffer(buffer, declaredMime = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createServiceError('File foto tidak boleh kosong.', 400, 'EMPTY_FILE');
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw createServiceError('Ukuran foto profil maksimal 2 MB.', 413, 'FILE_TOO_LARGE');
  }

  const headText = buffer.subarray(0, Math.min(512, buffer.length)).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.includes('<script') ||
    headText.includes('<?php')
  ) {
    throw createServiceError(
      'Format SVG, HTML, atau skrip tidak diizinkan. Gunakan gambar JPG, PNG, atau WebP.',
      400,
      'INVALID_IMAGE_TYPE'
    );
  }

  let detected = null;
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detected = { ext: '.png', mime: 'image/png' };
  } else if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detected = { ext: '.jpg', mime: 'image/jpeg' };
  } else if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    detected = { ext: '.webp', mime: 'image/webp' };
  }

  if (!detected) {
    throw createServiceError(
      'File bukan gambar valid (hanya mendukung JPEG, PNG, atau WebP).',
      400,
      'INVALID_IMAGE_MAGIC_BYTES'
    );
  }

  const normalizedDeclared = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  if (normalizedDeclared) {
    const aliasNormalized = normalizedDeclared === 'image/jpg' ? 'image/jpeg' : normalizedDeclared;
    if (
      aliasNormalized !== 'application/octet-stream' &&
      aliasNormalized !== detected.mime
    ) {
      throw createServiceError(
        'Tipe MIME file tidak sesuai dengan konten gambar sebenarnya.',
        400,
        'MIME_MISMATCH'
      );
    }
  }

  return detected;
}

/**
 * Parses either raw image/* payload OR multipart/form-data payload into { buffer, declaredMime }.
 */
function extractAvatarPayloadFromRawBody(rawBody, contentTypeHeader) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    throw createServiceError('Unggahan foto profil tidak ditemukan.', 400, 'FILE_REQUIRED');
  }

  const contentType = String(contentTypeHeader || '').trim();
  const lowerType = contentType.toLowerCase();

  if (lowerType.startsWith('multipart/form-data')) {
    const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    if (!boundaryMatch) {
      throw createServiceError('Header multipart boundary tidak valid.', 400, 'INVALID_MULTIPART');
    }
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const boundaryBuf = Buffer.from(`--${boundary}`, 'latin1');
    const headerSep = Buffer.from('\r\n\r\n', 'latin1');

    let pos = rawBody.indexOf(boundaryBuf);
    while (pos !== -1) {
      const partStart = pos + boundaryBuf.length;
      if (rawBody.subarray(partStart, partStart + 2).toString('latin1') === '--') {
        break;
      }

      const nextBoundary = rawBody.indexOf(boundaryBuf, partStart);
      if (nextBoundary === -1) break;

      const partSlice = rawBody.subarray(partStart, nextBoundary);
      const sepIdx = partSlice.indexOf(headerSep);
      if (sepIdx !== -1) {
        const headersText = partSlice.subarray(0, sepIdx).toString('utf8');
        if (/name="(?:avatar|file)"/i.test(headersText) || /filename="/i.test(headersText)) {
          let fileBuf = partSlice.subarray(sepIdx + headerSep.length);
          if (fileBuf.length >= 2 && fileBuf[fileBuf.length - 2] === 0x0d && fileBuf[fileBuf.length - 1] === 0x0a) {
            fileBuf = fileBuf.subarray(0, fileBuf.length - 2);
          }
          const ctMatch = headersText.match(/content-type:\s*([^\r\n;]+)/i);
          return {
            buffer: fileBuf,
            declaredMime: ctMatch ? ctMatch[1].trim() : ''
          };
        }
      }
      pos = nextBoundary;
    }

    throw createServiceError('Field file foto (avatar) tidak ditemukan dalam form upload.', 400, 'FILE_REQUIRED');
  }

  if (lowerType.startsWith('image/')) {
    return {
      buffer: rawBody,
      declaredMime: lowerType.split(';')[0].trim()
    };
  }

  throw createServiceError(
    'Content-Type tidak didukung. Gunakan format gambar JPEG, PNG, atau WebP.',
    415,
    'UNSUPPORTED_MEDIA_TYPE'
  );
}

async function uploadAvatar(userId, rawBody, contentTypeHeader, req) {
  const { buffer, declaredMime } = extractAvatarPayloadFromRawBody(rawBody, contentTypeHeader);
  const { ext, mime } = inspectImageBuffer(buffer, declaredMime);

  const [existingRows] = await pool.query(
    'SELECT id, avatar_filename FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (existingRows.length === 0) {
    throw createServiceError('Akun pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  const previousFilename = existingRows[0].avatar_filename;
  const newFilename = `${crypto.randomUUID()}${ext}`;
  ensureAvatarUploadDir();
  const targetPath = resolveSafeAvatarPath(newFilename);
  if (!targetPath) {
    throw createServiceError('Gagal menentukan lokasi penyimpanan foto.', 500, 'STORAGE_ERROR');
  }

  fs.writeFileSync(targetPath, buffer, { flag: 'wx' });

  try {
    await pool.query(
      `UPDATE users
       SET avatar_filename = ?, avatar_mime = ?, avatar_updated_at = NOW(), updated_by = ?
       WHERE id = ?`,
      [newFilename, mime, userId, userId]
    );

    if (previousFilename && previousFilename !== newFilename) {
      deleteAvatarFileSafe(previousFilename);
    }

    await logAudit({
      actorId: userId,
      targetUserId: userId,
      action: 'PROFILE_AVATAR_UPDATED',
      details: { mime, sizeBytes: buffer.length },
      req
    });

    return getProfile(userId, req && req.session ? req.session.meta : null);
  } catch (err) {
    deleteAvatarFileSafe(newFilename);
    throw err;
  }
}

async function getAvatarFile(userId) {
  const [rows] = await pool.query(
    'SELECT avatar_filename, avatar_mime FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (rows.length === 0 || !rows[0].avatar_filename) {
    throw createServiceError('Foto profil belum diatur.', 404, 'AVATAR_NOT_FOUND');
  }

  const filePath = resolveSafeAvatarPath(rows[0].avatar_filename);
  if (!filePath || !fs.existsSync(filePath)) {
    throw createServiceError('File foto profil tidak ditemukan.', 404, 'AVATAR_FILE_MISSING');
  }

  return {
    filePath,
    mime: rows[0].avatar_mime || 'application/octet-stream'
  };
}

async function removeAvatar(userId, req) {
  const [rows] = await pool.query(
    'SELECT avatar_filename FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (rows.length === 0) {
    throw createServiceError('Akun pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  const oldFile = rows[0].avatar_filename;
  await pool.query(
    `UPDATE users
     SET avatar_filename = NULL, avatar_mime = NULL, avatar_updated_at = NULL, updated_by = ?
     WHERE id = ?`,
    [userId, userId]
  );

  if (oldFile) {
    deleteAvatarFileSafe(oldFile);
  }

  await logAudit({
    actorId: userId,
    targetUserId: userId,
    action: 'PROFILE_AVATAR_REMOVED',
    req
  });

  return getProfile(userId, req && req.session ? req.session.meta : null);
}

async function changeOwnPassword(userId, { currentPassword, newPassword, confirmPassword }, req) {
  const user = await authService.findUserWithPasswordById(userId);
  if (!user || !Number(user.is_active)) {
    throw createServiceError('Akun Anda tidak aktif atau tidak ditemukan.', 401, 'ACCOUNT_INACTIVE');
  }

  const isCurrentValid = await authService.verifyPassword(currentPassword, user.password);
  if (!isCurrentValid) {
    await logAudit({
      actorId: userId,
      targetUserId: userId,
      action: 'PROFILE_PASSWORD_CHANGE_FAILED',
      details: { reason: 'Invalid current password' },
      req
    });
    throw createServiceError('Password saat ini yang Anda masukkan salah.', 400, 'INVALID_CURRENT_PASSWORD');
  }

  if (newPassword !== confirmPassword) {
    throw createServiceError(
      'Konfirmasi password baru tidak cocok dengan password baru.',
      400,
      'PASSWORD_MISMATCH'
    );
  }

  const isSameAsOld =
    newPassword === currentPassword || (await authService.verifyPassword(newPassword, user.password));
  if (isSameAsOld) {
    throw createServiceError(
      'Password baru tidak boleh sama dengan password saat ini.',
      400,
      'PASSWORD_REUSE_FORBIDDEN'
    );
  }

  const policy = validatePasswordPolicy(newPassword, {
    username: user.username,
    name: user.name,
    email: user.email
  });
  if (!policy.valid) {
    throw createServiceError(policy.message, 400, 'PASSWORD_POLICY_FAILED', policy.errors);
  }

  const newHash = await authService.hashPassword(newPassword);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    await connection.query(
      `UPDATE users
       SET password = ?, must_change_password = 0, password_changed_at = NOW(), updated_by = ?
       WHERE id = ? AND is_active = 1`,
      [newHash, userId, userId]
    );

    const invalidatedCount = await authService.invalidateUserSessions(userId, { connection });

    await logAudit({
      actorId: userId,
      targetUserId: userId,
      action: 'PROFILE_PASSWORD_CHANGED',
      details: { invalidatedSessionsCount: invalidatedCount, requireRelogin: true },
      req,
      connection
    });

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function listActiveSessions(userId, currentSessionId) {
  const numericUserId = Number(userId);
  const [rows] = await pool.query(
    `SELECT session_id, expires, data
     FROM sessions
     WHERE expires > UNIX_TIMESTAMP()`
  );

  const userSessions = [];
  for (const row of rows) {
    try {
      const parsed = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      if (!parsed || !parsed.user || Number(parsed.user.id) !== numericUserId) {
        continue;
      }

      const meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {};
      const expiresMs = Number(row.expires) * 1000;
      const isCurrent = row.session_id === currentSessionId;
      userSessions.push({
        id: computeSessionTokenId(row.session_id),
        isCurrent,
        device: parseUserAgentSummary(meta.userAgent) || null,
        ipAddress: meta.ipAddress || null,
        loginAt: meta.loginAt || null,
        lastActiveAt: meta.lastActiveAt || meta.loginAt || null,
        expiresAt: Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null
      });
    } catch (_err) {
      // Ignore malformed session row
    }
  }

  userSessions.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    const tA = Date.parse(a.lastActiveAt || a.loginAt || 0) || 0;
    const tB = Date.parse(b.lastActiveAt || b.loginAt || 0) || 0;
    return tB - tA;
  });

  return userSessions;
}

async function revokeSession(userId, tokenId, currentSessionId, req) {
  const numericUserId = Number(userId);
  const [rows] = await pool.query(
    `SELECT session_id, data
     FROM sessions
     WHERE expires > UNIX_TIMESTAMP()`
  );

  let matchedSession = null;
  for (const row of rows) {
    try {
      const parsed = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      if (!parsed || !parsed.user || Number(parsed.user.id) !== numericUserId) {
        continue;
      }
      if (computeSessionTokenId(row.session_id) === tokenId) {
        matchedSession = {
          sessionId: row.session_id,
          meta: parsed.meta || {}
        };
        break;
      }
    } catch (_err) {
      // Ignore malformed payload
    }
  }

  if (!matchedSession) {
    throw createServiceError('Sesi tidak ditemukan atau sudah berakhir.', 404, 'SESSION_NOT_FOUND');
  }

  if (matchedSession.sessionId === currentSessionId) {
    throw createServiceError(
      'Sesi saat ini tidak dapat dicabut dari daftar ini. Gunakan tombol Keluar.',
      400,
      'CANNOT_REVOKE_CURRENT_SESSION'
    );
  }

  await pool.query('DELETE FROM sessions WHERE session_id = ?', [matchedSession.sessionId]);

  await logAudit({
    actorId: numericUserId,
    targetUserId: numericUserId,
    action: 'SESSION_REVOKED',
    details: {
      revokedDevice: parseUserAgentSummary(matchedSession.meta.userAgent),
      revokedIp: matchedSession.meta.ipAddress || null
    },
    req
  });

  return listActiveSessions(numericUserId, currentSessionId);
}

function formatActivityDescription(action, parsedDetails, entityType, entityId) {
  if (!parsedDetails) {
    return entityType && entityId ? `${entityType} #${entityId}` : action.replace(/_/g, ' ');
  }
  if (typeof parsedDetails === 'string') return parsedDetails;

  const parts = [];
  if (parsedDetails.itemCode && parsedDetails.itemName) {
    parts.push(`${parsedDetails.itemCode} - ${parsedDetails.itemName}`);
  } else if (parsedDetails.code && parsedDetails.name) {
    parts.push(`${parsedDetails.code} - ${parsedDetails.name}`);
  } else if (parsedDetails.name) {
    parts.push(String(parsedDetails.name));
  }
  if (parsedDetails.newEmail) {
    parts.push(`Email baru: ${parsedDetails.newEmail}`);
  } else if (parsedDetails.pendingEmail) {
    parts.push(`Menunggu verifikasi: ${parsedDetails.pendingEmail}`);
  }
  if (parsedDetails.revokedDevice) {
    parts.push(`Perangkat: ${parsedDetails.revokedDevice}`);
  }
  if (parsedDetails.reason) {
    parts.push(String(parsedDetails.reason));
  }
  if (parts.length > 0) return parts.join(' • ');

  if (action === 'PROFILE_UPDATED') {
    const flags = [];
    if (parsedDetails.nameChanged) flags.push('Nama diperbarui');
    if (parsedDetails.emailChanged) flags.push('Email diperbarui');
    return flags.length > 0 ? flags.join(', ') : 'Informasi profil disimpan';
  }
  if (action === 'PROFILE_PREFERENCES_UPDATED') {
    return 'Preferensi tampilan & notifikasi diperbarui';
  }
  if (action === 'PROFILE_PASSWORD_CHANGED') {
    return 'Password akun diubah dan seluruh sesi aktif diakhiri';
  }
  if (action === 'LOGIN_SUCCESS') {
    return parsedDetails.role ? `Masuk sebagai ${parsedDetails.role}` : 'Autentikasi berhasil';
  }
  return entityType && entityId ? `${entityType} #${entityId}` : action.replace(/_/g, ' ');
}

async function listOwnActivities(userId, query = {}) {
  const { page, limit, offset } = parsePagination(query, { defaultLimit: 10, maxLimit: 50 });
  const typeFilter = String(query.type || 'all').trim().toLowerCase();
  const startDate = query.startDate ? String(query.startDate).trim() : '';
  const endDate = query.endDate ? String(query.endDate).trim() : '';

  if (startDate && endDate && startDate > endDate) {
    throw createServiceError(
      'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.',
      400,
      'INVALID_DATE_RANGE'
    );
  }

  const conditions = ['actor_id = ?'];
  const params = [Number(userId)];

  if (typeFilter && typeFilter !== 'all') {
    const matchingActions = Object.entries(ACTION_CATEGORY_MAP)
      .filter(([, meta]) => meta.category === typeFilter)
      .map(([actionName]) => actionName);

    if (matchingActions.length === 0) {
      throw createServiceError('Filter jenis aktivitas tidak valid.', 400, 'INVALID_ACTIVITY_FILTER');
    }
    const placeholders = matchingActions.map(() => '?').join(', ');
    conditions.push(`action IN (${placeholders})`);
    params.push(...matchingActions);
  }

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(`${startDate} 00:00:00`);
  }
  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(`${endDate} 23:59:59`);
  }

  const whereClause = conditions.join(' AND ');

  const [[countRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM audit_logs WHERE ${whereClause}`,
    params
  );
  const total = Number(countRow.total) || 0;

  const [rows] = await pool.query(
    `SELECT id, action, entity_type, entity_id, details, ip_address, user_agent, created_at
     FROM audit_logs
     WHERE ${whereClause}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const items = rows.map((row) => {
    let parsedDetails = null;
    if (row.details) {
      try {
        parsedDetails = JSON.parse(row.details);
      } catch (_err) {
        parsedDetails = row.details;
      }
    }

    const meta = ACTION_CATEGORY_MAP[row.action] || {
      category: 'other',
      label: row.action.replace(/_/g, ' '),
      status: /FAILED|BLOCKED|REJECT/i.test(row.action) ? 'Gagal' : 'Berhasil'
    };

    return {
      id: row.id,
      action: row.action,
      category: meta.category,
      activity_type: meta.label,
      description: formatActivityDescription(row.action, parsedDetails, row.entity_type, row.entity_id),
      status: meta.status,
      ip_address: row.ip_address || null,
      device: parseUserAgentSummary(row.user_agent) || null,
      created_at: row.created_at
    };
  });

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    activities: items,
    pagination: {
      page,
      limit,
      total,
      totalPages
    }
  };
}

async function updatePreferences(userId, { date_format, rows_per_page, in_app_notifications }, req) {
  const existing = await getUserPreferences(userId);
  const nextDateFormat = date_format !== undefined ? date_format : existing.date_format;
  const nextRowsPerPage = rows_per_page !== undefined ? Number(rows_per_page) : existing.rows_per_page;
  const nextInAppNotifs =
    in_app_notifications !== undefined ? Boolean(in_app_notifications) : existing.in_app_notifications;

  await pool.query(
    `INSERT INTO user_preferences (user_id, date_format, rows_per_page, in_app_notifications)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       date_format = VALUES(date_format),
       rows_per_page = VALUES(rows_per_page),
       in_app_notifications = VALUES(in_app_notifications)`,
    [userId, nextDateFormat, nextRowsPerPage, nextInAppNotifs ? 1 : 0]
  );

  await logAudit({
    actorId: userId,
    targetUserId: userId,
    action: 'PROFILE_PREFERENCES_UPDATED',
    details: {
      date_format: nextDateFormat,
      rows_per_page: nextRowsPerPage,
      in_app_notifications: nextInAppNotifs
    },
    req
  });

  return getUserPreferences(userId);
}

module.exports = {
  AVATAR_UPLOAD_DIR,
  MAX_AVATAR_BYTES,
  DEFAULT_PREFERENCES,
  parseUserAgentSummary,
  recordLoginSessionMetadata,
  touchSessionActivity,
  getUserPreferences,
  getProfile,
  updateOwnProfile,
  verifyEmailChangeOtp,
  cancelPendingEmailChange,
  inspectImageBuffer,
  uploadAvatar,
  getAvatarFile,
  removeAvatar,
  changeOwnPassword,
  listActiveSessions,
  revokeSession,
  listOwnActivities,
  updatePreferences
};

