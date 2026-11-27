/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUTH SERVICE
 * User queries and password hashing via bcrypt
 * =============================================================================
 */

const bcrypt = require('bcrypt');
const { pool } = require('../config/database');

const BCRYPT_SALT_ROUNDS = 12;

/**
 * Find user by username or email
 * @param {string} identifier - Username or Email
 * @returns {Promise<object|null>}
 */
async function findUserByUsernameOrEmail(identifier) {
  if (!identifier) return null;
  const cleanId = String(identifier).trim().toLowerCase();

  const query = `
    SELECT id, name, username, email, password, role, area_gudang, must_change_password, password_changed_at, is_active, created_at, updated_at
    FROM users
    WHERE LOWER(username) = ? OR LOWER(email) = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [cleanId, cleanId]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Find user by primary ID (excluding password)
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function findUserById(id) {
  if (!id) return null;
  const query = `
    SELECT id, name, username, email, role, area_gudang, must_change_password, password_changed_at, is_active, created_at, updated_at
    FROM users
    WHERE id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [id]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Find user by ID including password hash for credential verification only
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function findUserWithPasswordById(id) {
  if (!id) return null;
  const query = `
    SELECT id, name, username, email, password, role, area_gudang, must_change_password, password_changed_at, is_active, created_at, updated_at
    FROM users
    WHERE id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [id]);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Compare plain password against bcrypt hash
 * @param {string} plainPassword
 * @param {string} hashedPassword
 * @returns {Promise<boolean>}
 */
async function verifyPassword(plainPassword, hashedPassword) {
  if (!plainPassword || !hashedPassword) return false;
  return bcrypt.compare(plainPassword, hashedPassword);
}

/**
 * Hash password with bcrypt
 * @param {string} plainPassword
 * @returns {Promise<string>}
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
}

/**
 * Create a new user (for admin seeding or registration)
 * @param {object} userData
 * @returns {Promise<object>}
 */
async function createUser({ name, username, email, password, role = 'user', is_active = 1 }) {
  const hashedPassword = await hashPassword(password);
  const cleanUsername = String(username).trim();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(name).trim();

  const query = `
    INSERT INTO users (name, username, email, password, role, is_active)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const [result] = await pool.query(query, [
    cleanName,
    cleanUsername,
    cleanEmail,
    hashedPassword,
    role,
    is_active ? 1 : 0
  ]);

  return {
    id: result.insertId,
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    role,
    is_active: is_active ? 1 : 0
  };
}

/**
 * Shapes user row safely for session storage and API responses (never contains password).
 * @param {object|null} user
 * @returns {object|null}
 */
function formatSessionUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: String(user.role || '').toLowerCase(),
    area_gudang: user.area_gudang || null,
    must_change_password: Boolean(Number(user.must_change_password))
  };
}

/**
 * Deletes all MySQL session rows belonging to the given user ID.
 * Uses strict JSON parsing to prevent ID substring false positives.
 *
 * @param {number} userId
 * @param {object} [options]
 * @param {string|null} [options.excludeSessionId]
 * @param {import('mysql2/promise').PoolConnection|null} [options.connection]
 * @returns {Promise<number>} Number of invalidated sessions
 */
async function invalidateUserSessions(userId, options = {}) {
  const numericId = Number(userId);
  if (!Number.isInteger(numericId) || numericId <= 0) return 0;

  const { excludeSessionId = null, connection = null } = options;
  const executor = connection || pool;

  const [rows] = await executor.query(
    'SELECT session_id, data FROM sessions WHERE data LIKE ?',
    [`%"id":${numericId}%`]
  );

  const idsToDelete = [];
  for (const row of rows) {
    if (excludeSessionId && row.session_id === excludeSessionId) {
      continue;
    }
    try {
      const parsed = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      if (parsed && parsed.user && Number(parsed.user.id) === numericId) {
        idsToDelete.push(row.session_id);
      }
    } catch (_err) {
      // Ignore malformed session payloads
    }
  }

  if (idsToDelete.length === 0) return 0;

  const placeholders = idsToDelete.map(() => '?').join(', ');
  const [delResult] = await executor.query(
    `DELETE FROM sessions WHERE session_id IN (${placeholders})`,
    idsToDelete
  );
  return delResult.affectedRows || 0;
}

/**
 * Atomically updates a user's password after first-login temporary password change,
 * clears must_change_password, records password_changed_at, writes audit log,
 * and invalidates all active sessions for that user.
 *
 * @param {number} userId
 * @param {string} newPasswordHash
 * @param {import('express').Request|null} [req]
 * @returns {Promise<void>}
 */
async function completeTemporaryPasswordChange(userId, newPasswordHash, req = null) {
  const { logAudit } = require('./auditService');
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [updateResult] = await connection.query(
      `UPDATE users
       SET password = ?, must_change_password = 0, password_changed_at = NOW(), updated_by = ?
       WHERE id = ? AND is_active = 1`,
      [newPasswordHash, userId, userId]
    );

    if (!updateResult || updateResult.affectedRows !== 1) {
      throw new Error('User account is inactive or not found during password change.');
    }

    await invalidateUserSessions(userId, { connection });

    await logAudit({
      actorId: userId,
      targetUserId: userId,
      action: 'TEMP_PASSWORD_CHANGED',
      details: { reason: 'First-login temporary password replaced' },
      req,
      connection
    });

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  findUserByUsernameOrEmail,
  findUserById,
  findUserWithPasswordById,
  verifyPassword,
  hashPassword,
  createUser,
  formatSessionUser,
  invalidateUserSessions,
  completeTemporaryPasswordChange
};

