/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - USER MANAGEMENT SERVICE
 * Handles Admin CRUD, filtering, pagination, RBAC guards, and status toggles
 * =============================================================================
 */

const { pool } = require('../config/database');
const authService = require('./authService');
const { validatePasswordPolicy } = require('../utils/passwordValidator');
const { logAudit } = require('./auditService');
const { emitUserEvent } = require('../realtime/eventBus');

const ALLOWED_MANAGEABLE_ROLES = ['admin', 'operator', 'pimpinan'];
const SAFE_USER_COLUMNS = `
  id, name, username, email, role, area_gudang,
  is_active, must_change_password, password_changed_at,
  created_by, updated_by, created_at, updated_at
`;

function createServiceError(message, statusCode = 400, code = 'VALIDATION_ERROR', errors = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (errors) err.errors = errors;
  return err;
}

function escapeLikePattern(str) {
  return String(str).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function normalizeBooleanFlag(val, defaultVal = 1) {
  if (val === undefined || val === null || val === '') return defaultVal;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'aktif', 'active', 'yes'].includes(s)) return 1;
  if (['0', 'false', 'nonaktif', 'inactive', 'no'].includes(s)) return 0;
  return defaultVal;
}

function formatSafeUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    role: String(row.role || '').toLowerCase(),
    area_gudang: row.area_gudang || null,
    is_active: Boolean(Number(row.is_active)),
    must_change_password: Boolean(Number(row.must_change_password)),
    password_changed_at: row.password_changed_at || null,
    created_by: row.created_by || null,
    updated_by: row.updated_by || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function validateUserMetadataInput({ name, username, email, role, area_gudang }, { isEdit = false, existingRole = null } = {}) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
  const cleanArea = typeof area_gudang === 'string' ? area_gudang.trim() : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    throw createServiceError('Nama lengkap wajib diisi (2 - 100 karakter).');
  }

  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(cleanUsername)) {
    throw createServiceError(
      'Username harus 3 - 50 karakter dan hanya boleh berisi huruf, angka, titik (.), underscore (_), atau hubung (-).'
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 100) {
    throw createServiceError('Format email tidak valid.');
  }

  const validRoles = isEdit && existingRole === 'user'
    ? [...ALLOWED_MANAGEABLE_ROLES, 'user']
    : ALLOWED_MANAGEABLE_ROLES;

  if (!validRoles.includes(cleanRole)) {
    throw createServiceError('Role tidak valid. Pilihan role yang tersedia: Admin, Operator, Pimpinan.');
  }

  if (cleanRole === 'operator' && cleanArea.length === 0) {
    throw createServiceError('Area / Gudang wajib dipilih untuk role Operator.');
  }

  return {
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    role: cleanRole,
    area_gudang: cleanRole === 'operator' ? cleanArea : (cleanArea || null)
  };
}

/**
 * Computes summary statistics across all accounts for Manage User cards.
 */
async function getUserStats() {
  const [rows] = await pool.query(`
    SELECT
      COUNT(*) AS totalUsers,
      SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS activeUsers,
      SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactiveUsers
    FROM users
  `);

  const summary = rows[0] || { totalUsers: 0, activeUsers: 0, inactiveUsers: 0 };
  return {
    totalUsers: Number(summary.totalUsers || 0),
    activeUsers: Number(summary.activeUsers || 0),
    inactiveUsers: Number(summary.inactiveUsers || 0),
    totalRoles: ALLOWED_MANAGEABLE_ROLES.length
  };
}

/**
 * List users with search, role, status filter, and pagination.
 */
async function listUsers({ search = '', role = '', status = '', page = 1, limit = 10 } = {}) {
  const conditions = [];
  const params = [];

  const cleanSearch = typeof search === 'string' ? search.trim() : '';
  if (cleanSearch.length > 0) {
    const pattern = `%${escapeLikePattern(cleanSearch)}%`;
    conditions.push('(name LIKE ? OR username LIKE ? OR email LIKE ? OR area_gudang LIKE ?)');
    params.push(pattern, pattern, pattern, pattern);
  }

  const cleanRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
  if (cleanRole && cleanRole !== 'all' && cleanRole !== 'semua') {
    conditions.push('LOWER(role) = ?');
    params.push(cleanRole);
  }

  const cleanStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (['aktif', 'active', '1', 'true'].includes(cleanStatus)) {
    conditions.push('is_active = 1');
  } else if (['nonaktif', 'inactive', '0', 'false'].includes(cleanStatus)) {
    conditions.push('is_active = 0');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);
  const requestedPage = Math.max(parseInt(page, 10) || 1, 1);

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total FROM users ${whereClause}`,
    params
  );
  const total = Number(countRows[0]?.total || 0);
  const totalPages = Math.max(Math.ceil(total / safeLimit), 1);
  const safePage = Math.min(requestedPage, totalPages);
  const offset = (safePage - 1) * safeLimit;

  const [userRows] = await pool.query(
    `SELECT ${SAFE_USER_COLUMNS}
     FROM users
     ${whereClause}
     ORDER BY id ASC
     LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  const stats = await getUserStats();

  return {
    users: userRows.map(formatSafeUserRow),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages
    },
    stats
  };
}

/**
 * Fetch single user safely by ID.
 */
async function getUserById(userId) {
  const numericId = parseInt(userId, 10);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw createServiceError('ID pengguna tidak valid.', 400, 'INVALID_ID');
  }

  const [rows] = await pool.query(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
    [numericId]
  );

  if (rows.length === 0) {
    throw createServiceError('Pengguna tidak ditemukan.', 404, 'USER_NOT_FOUND');
  }

  return formatSafeUserRow(rows[0]);
}

/**
 * Checks uniqueness of username and email (case-insensitive).
 */
async function ensureUniqueCredentials({ username, email, excludeUserId = null }) {
  const query = excludeUserId
    ? 'SELECT id, username, email FROM users WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)) AND id <> ? LIMIT 1'
    : 'SELECT id, username, email FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1';
  const params = excludeUserId ? [username, email, excludeUserId] : [username, email];

  const [rows] = await pool.query(query, params);
  if (rows.length > 0) {
    const existing = rows[0];
    if (String(existing.username).toLowerCase() === username.toLowerCase()) {
      throw createServiceError(`Username "${username}" sudah digunakan.`, 409, 'DUPLICATE_USERNAME');
    }
    throw createServiceError(`Email "${email}" sudah terdaftar.`, 409, 'DUPLICATE_EMAIL');
  }
}

/**
 * Counts remaining active Admins excluding the given user ID.
 */
async function countOtherActiveAdmins(excludeUserId) {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS cnt FROM users WHERE LOWER(role) = 'admin' AND is_active = 1 AND id <> ?",
    [excludeUserId]
  );
  return Number(rows[0]?.cnt || 0);
}

/**
 * Create a new user by Admin with temporary password and must_change_password = 1.
 */
async function createManagedUser(payload, actorId, req = null) {
  const cleanMeta = validateUserMetadataInput(payload, { isEdit: false });
  const tempPassword =
    typeof payload.temporaryPassword === 'string'
      ? payload.temporaryPassword
      : payload.password;
  const confirmPassword = payload.confirmPassword;
  const isActive = normalizeBooleanFlag(payload.is_active, 1);

  if (typeof tempPassword !== 'string' || tempPassword.length === 0) {
    throw createServiceError('Password sementara wajib diisi.');
  }

  if (confirmPassword !== undefined && tempPassword !== confirmPassword) {
    throw createServiceError('Konfirmasi password tidak cocok dengan password sementara.');
  }

  const policy = validatePasswordPolicy(tempPassword, {
    username: cleanMeta.username,
    name: cleanMeta.name,
    email: cleanMeta.email
  });

  if (!policy.valid) {
    throw createServiceError(policy.message, 400, 'WEAK_PASSWORD', policy.errors);
  }

  await ensureUniqueCredentials({ username: cleanMeta.username, email: cleanMeta.email });

  const hashedPassword = await authService.hashPassword(tempPassword);
  const finalArea = cleanMeta.role === 'operator' ? cleanMeta.area_gudang : null;

  const [insertResult] = await pool.query(
    `INSERT INTO users
      (name, username, email, password, role, area_gudang, must_change_password, password_changed_at, is_active, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?)`,
    [
      cleanMeta.name,
      cleanMeta.username,
      cleanMeta.email,
      hashedPassword,
      cleanMeta.role,
      finalArea,
      isActive,
      actorId,
      actorId
    ]
  );

  const createdUser = await getUserById(insertResult.insertId);

  await logAudit({
    actorId,
    targetUserId: createdUser.id,
    action: 'USER_CREATED',
    details: {
      username: createdUser.username,
      email: createdUser.email,
      role: createdUser.role,
      area_gudang: createdUser.area_gudang,
      is_active: createdUser.is_active,
      must_change_password: true
    },
    req
  });

  try {
    await emitUserEvent('user:created', { userId: createdUser.id, role: createdUser.role });
  } catch (_rtErr) {}

  return createdUser;
}

/**
 * Update existing user details by Admin (and optionally reset temporary password).
 */
async function updateManagedUser(userId, payload, actorId, req = null) {
  const existing = await getUserById(userId);
  const cleanMeta = validateUserMetadataInput(
    {
      name: payload.name !== undefined ? payload.name : existing.name,
      username: payload.username !== undefined ? payload.username : existing.username,
      email: payload.email !== undefined ? payload.email : existing.email,
      role: payload.role !== undefined ? payload.role : existing.role,
      area_gudang: payload.area_gudang !== undefined ? payload.area_gudang : existing.area_gudang
    },
    { isEdit: true, existingRole: existing.role }
  );

  const nextActive =
    payload.is_active !== undefined
      ? normalizeBooleanFlag(payload.is_active, existing.is_active ? 1 : 0)
      : (existing.is_active ? 1 : 0);

  // Prevent self-demotion or self-deactivation
  if (Number(existing.id) === Number(actorId)) {
    if (!nextActive) {
      throw createServiceError('Anda tidak dapat menonaktifkan akun Anda sendiri yang sedang aktif.', 400, 'SELF_DEACTIVATION_FORBIDDEN');
    }
    if (existing.role === 'admin' && cleanMeta.role !== 'admin') {
      throw createServiceError('Anda tidak dapat menurunkan role Admin milik Anda sendiri.', 400, 'SELF_ROLE_DOWNGRADE_FORBIDDEN');
    }
  }

  // Prevent removing or deactivating the last active Admin
  const wasActiveAdmin = existing.role === 'admin' && existing.is_active;
  const willStayActiveAdmin = cleanMeta.role === 'admin' && Boolean(nextActive);
  if (wasActiveAdmin && !willStayActiveAdmin) {
    const otherAdmins = await countOtherActiveAdmins(existing.id);
    if (otherAdmins === 0) {
      throw createServiceError(
        'Minimal harus terdapat satu akun Admin aktif di sistem.',
        400,
        'LAST_ADMIN_PROTECTION'
      );
    }
  }

  await ensureUniqueCredentials({
    username: cleanMeta.username,
    email: cleanMeta.email,
    excludeUserId: existing.id
  });

  const finalArea = cleanMeta.role === 'operator' ? cleanMeta.area_gudang : null;

  // Optional temporary password reset if Admin fills temporary password on edit
  const tempPassword =
    typeof payload.temporaryPassword === 'string' && payload.temporaryPassword.length > 0
      ? payload.temporaryPassword
      : null;

  let shouldInvalidateSessions = !nextActive;

  if (tempPassword !== null) {
    if (payload.confirmPassword !== undefined && tempPassword !== payload.confirmPassword) {
      throw createServiceError('Konfirmasi password tidak cocok dengan password sementara.');
    }

    const policy = validatePasswordPolicy(tempPassword, {
      username: cleanMeta.username,
      name: cleanMeta.name,
      email: cleanMeta.email
    });
    if (!policy.valid) {
      throw createServiceError(policy.message, 400, 'WEAK_PASSWORD', policy.errors);
    }

    const hashedPassword = await authService.hashPassword(tempPassword);
    await pool.query(
      `UPDATE users
       SET name = ?, username = ?, email = ?, role = ?, area_gudang = ?,
           is_active = ?, password = ?, must_change_password = 1, password_changed_at = NULL,
           updated_by = ?
       WHERE id = ?`,
      [
        cleanMeta.name,
        cleanMeta.username,
        cleanMeta.email,
        cleanMeta.role,
        finalArea,
        nextActive,
        hashedPassword,
        actorId,
        existing.id
      ]
    );
    shouldInvalidateSessions = true;
  } else {
    await pool.query(
      `UPDATE users
       SET name = ?, username = ?, email = ?, role = ?, area_gudang = ?,
           is_active = ?, updated_by = ?
       WHERE id = ?`,
      [
        cleanMeta.name,
        cleanMeta.username,
        cleanMeta.email,
        cleanMeta.role,
        finalArea,
        nextActive,
        actorId,
        existing.id
      ]
    );
  }

  if (shouldInvalidateSessions) {
    await authService.invalidateUserSessions(existing.id);
  }

  const updatedUser = await getUserById(existing.id);

  await logAudit({
    actorId,
    targetUserId: updatedUser.id,
    action: tempPassword ? 'USER_UPDATED_TEMP_PASSWORD_RESET' : 'USER_UPDATED',
    details: {
      before: {
        name: existing.name,
        username: existing.username,
        email: existing.email,
        role: existing.role,
        area_gudang: existing.area_gudang,
        is_active: existing.is_active
      },
      after: {
        name: updatedUser.name,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.role,
        area_gudang: updatedUser.area_gudang,
        is_active: updatedUser.is_active
      },
      tempPasswordReset: Boolean(tempPassword)
    },
    req
  });

  try {
    const permChanged = existing.role !== updatedUser.role || existing.area_gudang !== updatedUser.area_gudang;
    await emitUserEvent(permChanged ? 'user:permissions-updated' : 'user:updated', {
      userId: updatedUser.id,
      role: updatedUser.role
    });
  } catch (_rtErr) {}

  return updatedUser;
}

/**
 * Toggle user active/inactive status safely.
 */
async function updateUserStatus(userId, isActiveInput, actorId, req = null) {
  const existing = await getUserById(userId);
  if (isActiveInput === undefined || isActiveInput === null) {
    throw createServiceError('Status aktif/nonaktif wajib ditentukan.');
  }

  const nextActive = normalizeBooleanFlag(isActiveInput, existing.is_active ? 0 : 1);

  if (Number(existing.id) === Number(actorId) && !nextActive) {
    throw createServiceError(
      'Anda tidak dapat menonaktifkan akun Anda sendiri yang sedang login.',
      400,
      'SELF_DEACTIVATION_FORBIDDEN'
    );
  }

  if (existing.role === 'admin' && existing.is_active && !nextActive) {
    const otherAdmins = await countOtherActiveAdmins(existing.id);
    if (otherAdmins === 0) {
      throw createServiceError(
        'Minimal harus terdapat satu akun Admin aktif di sistem.',
        400,
        'LAST_ADMIN_PROTECTION'
      );
    }
  }

  await pool.query(
    'UPDATE users SET is_active = ?, updated_by = ? WHERE id = ?',
    [nextActive, actorId, existing.id]
  );

  if (!nextActive) {
    await authService.invalidateUserSessions(existing.id);
  }

  const updatedUser = await getUserById(existing.id);

  await logAudit({
    actorId,
    targetUserId: updatedUser.id,
    action: nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    details: {
      previousActive: existing.is_active,
      newActive: updatedUser.is_active
    },
    req
  });

  try {
    await emitUserEvent(nextActive ? 'user:activated' : 'user:deactivated', {
      userId: updatedUser.id,
      role: updatedUser.role
    });
  } catch (_rtErr) {}

  return updatedUser;
}

module.exports = {
  ALLOWED_MANAGEABLE_ROLES,
  getUserStats,
  listUsers,
  getUserById,
  createManagedUser,
  updateManagedUser,
  updateUserStatus
};

