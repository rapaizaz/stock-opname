/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUDIT LOG SERVICE
 * Records user management and security events into `audit_logs`
 * =============================================================================
 */

const { pool } = require('../config/database');

const SENSITIVE_KEY_REGEX = /password|secret|token|hash/i;

/**
 * Recursively strips sensitive credentials before persisting audit details.
 * @param {*} value
 * @returns {*}
 */
function sanitizeAuditDetails(value) {
  if (value === null || value === undefined) {
    return null;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditDetails(item));
  }

  if (typeof value === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        continue;
      }
      clean[key] = sanitizeAuditDetails(val);
    }
    return clean;
  }

  return value;
}

/**
 * Extracts client IP address and User-Agent safely for column limits.
 * @param {import('express').Request|null} req
 */
function extractRequestMetadata(req) {
  if (!req) {
    return { ipAddress: null, userAgent: null };
  }

  const forwarded = req.headers && req.headers['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' && forwarded.split(',')[0].trim()) ||
    req.ip ||
    (req.socket && req.socket.remoteAddress) ||
    null;

  const rawUa =
    (typeof req.get === 'function' ? req.get('User-Agent') : null) ||
    (req.headers && req.headers['user-agent']) ||
    null;

  return {
    ipAddress: rawIp ? String(rawIp).slice(0, 45) : null,
    userAgent: rawUa ? String(rawUa).slice(0, 255) : null
  };
}

/**
 * Writes a security / management audit event to `audit_logs`.
 * Never stores plaintext passwords, temporary passwords, or password hashes.
 *
 * @param {object} params
 * @param {number|null} [params.actorId]
 * @param {number|null} [params.targetUserId]
 * @param {string|null} [params.entityType]
 * @param {number|null} [params.entityId]
 * @param {string} params.action
 * @param {object|string|null} [params.details]
 * @param {import('express').Request|null} [params.req]
 * @param {import('mysql2/promise').PoolConnection|null} [params.connection]
 * @returns {Promise<void>}
 */
async function logAudit({
  actorId = null,
  targetUserId = null,
  entityType = null,
  entityId = null,
  action,
  details = null,
  req = null,
  connection = null
}) {
  if (!action) return;

  const executor = connection || pool;
  const { ipAddress, userAgent } = extractRequestMetadata(req);
  const resolvedEntityType = entityType || (targetUserId ? 'users' : null);
  const resolvedEntityId = entityId !== null && entityId !== undefined ? entityId : (targetUserId || null);

  let serializedDetails = null;
  if (details !== null && details !== undefined) {
    if (typeof details === 'string') {
      serializedDetails = details;
    } else {
      serializedDetails = JSON.stringify(sanitizeAuditDetails(details));
    }
  }

  const query = `
    INSERT INTO audit_logs (actor_id, target_user_id, action, entity_type, entity_id, details, ip_address, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;

  try {
    await executor.query(query, [
      actorId || null,
      targetUserId || null,
      String(action).slice(0, 100),
      resolvedEntityType ? String(resolvedEntityType).slice(0, 100) : null,
      resolvedEntityId || null,
      serializedDetails,
      ipAddress,
      userAgent
    ]);
  } catch (error) {
    console.error('[AuditService] Failed to record audit log:', error.message);
  }
}

module.exports = {
  logAudit,
  sanitizeAuditDetails,
  extractRequestMetadata
};

