/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUTH & SECURITY MIDDLEWARE
 * Enforces active session checks, live DB is_active validation, mandatory
 * temporary password change enforcement, RBAC roles, and CSRF protection.
 * =============================================================================
 */

const crypto = require('crypto');
const authService = require('../services/authService');
const { touchSessionActivity } = require('../services/profileService');

const SESSION_COOKIE_NAME = process.env.SESSION_NAME || 'acm_sid';

/**
 * Ensures the session holds a CSRF token and returns it.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
function ensureCsrfToken(req) {
  if (!req || !req.session) return null;
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

/**
 * Validates session against live database user status and must_change_password flag.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {object} [options]
 * @param {boolean} [options.allowTempPassword=false]
 * @returns {Promise<object|null>}
 */
async function validateLiveSessionUser(req, res, { allowTempPassword = false } = {}) {
  if (!req.session || !req.session.user || !req.session.user.id) {
    res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: 'Authentication required. Please log in.'
    });
    return null;
  }

  const liveUser = await authService.findUserById(req.session.user.id);
  if (!liveUser || !Number(liveUser.is_active)) {
    await new Promise((resolve) => {
      if (req.session) {
        req.session.destroy(() => resolve());
      } else {
        resolve();
      }
    });
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.status(401).json({
      success: false,
      code: 'ACCOUNT_INACTIVE',
      message: 'Akun Anda telah dinonaktifkan atau tidak ditemukan. Silakan hubungi Admin.'
    });
    return null;
  }

  const normalizedUser = authService.formatSessionUser(liveUser);
  req.session.user = normalizedUser;
  req.user = normalizedUser;
  ensureCsrfToken(req);
  touchSessionActivity(req);

  if (!allowTempPassword && normalizedUser.must_change_password) {
    res.status(403).json({
      success: false,
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'Anda wajib mengganti password sementara sebelum mengakses aplikasi.',
      redirect: '/change-password.html'
    });
    return null;
  }

  return normalizedUser;
}

/**
 * Require full authenticated session (blocks inactive accounts and temp-password users).
 */
async function requireAuth(req, res, next) {
  try {
    const user = await validateLiveSessionUser(req, res, { allowTempPassword: false });
    if (!user) return;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Require authenticated session while allowing restricted temporary-password change flow.
 */
async function requireAuthAllowTempPassword(req, res, next) {
  try {
    const user = await validateLiveSessionUser(req, res, { allowTempPassword: true });
    if (!user) return;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Middleware factory for Role-Based Access Control (case-insensitive).
 * @param {string[]|string} allowedRoles
 */
function requireRole(allowedRoles = []) {
  const rolesArray = (Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles])
    .map((r) => String(r).trim().toLowerCase());

  return (req, res, next) => {
    const activeUser = req.user || (req.session && req.session.user);
    if (!activeUser || !activeUser.id) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        message: 'Authentication required. Please log in.'
      });
    }

    if (activeUser.must_change_password) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Anda wajib mengganti password sementara sebelum mengakses fitur ini.',
        redirect: '/change-password.html'
      });
    }

    const userRole = String(activeUser.role || '').trim().toLowerCase();
    if (!rolesArray.includes(userRole)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Access denied: insufficient permissions.'
      });
    }

    next();
  };
}

/**
 * Validates synchronizer CSRF token from `X-CSRF-Token` header on mutating endpoints.
 */
function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const sessionToken = req.session && req.session.csrfToken;
  const providedToken = req.get('X-CSRF-Token');

  if (!sessionToken || !providedToken || typeof providedToken !== 'string') {
    return res.status(403).json({
      success: false,
      code: 'CSRF_INVALID',
      message: 'Token keamanan (CSRF) tidak valid atau kedaluwarsa. Muat ulang halaman.'
    });
  }

  const bufA = Buffer.from(sessionToken, 'utf8');
  const bufB = Buffer.from(providedToken, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_INVALID',
      message: 'Token keamanan (CSRF) tidak valid. Muat ulang halaman.'
    });
  }

  next();
}

module.exports = {
  ensureCsrfToken,
  validateLiveSessionUser,
  requireAuth,
  requireAuthAllowTempPassword,
  requireRole,
  requireCsrf
};
