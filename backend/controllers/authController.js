/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUTH CONTROLLER
 * Real Session-based Authentication Controller
 * =============================================================================
 */

const authService = require('../services/authService');
const { ensureCsrfToken } = require('../middleware/authMiddleware');
const { validatePasswordPolicy } = require('../utils/passwordValidator');
const { logAudit } = require('../services/auditService');

/**
 * Handle User Login
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { username, password, rememberMe } = req.body;

    // 1. Validation
    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username/email dan password wajib diisi.'
      });
    }

    const cleanUsername = String(username).trim();
    const cleanPassword = String(password);

    // 2. Find user by username or email
    const user = await authService.findUserByUsernameOrEmail(cleanUsername);

    // 3. User not found -> Generic error to prevent user enumeration
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Username/email atau password salah.'
      });
    }

    // 4. Verify password with bcrypt
    const isPasswordValid = await authService.verifyPassword(cleanPassword, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Username/email atau password salah.'
      });
    }

    // 5. Check if account is active
    if (!user.is_active || Number(user.is_active) === 0) {
      return res.status(403).json({
        success: false,
        message: 'Akun Anda dinonaktifkan. Silakan hubungi Administrator.'
      });
    }

    // 6. Regenerate session ID to prevent Session Fixation attacks
    req.session.regenerate(async (err) => {
      if (err) {
        return next(err);
      }

      try {
        // Format clean user profile (NEVER store password or hash)
        const userProfile = authService.formatSessionUser(user);
        const mustChangePassword = Boolean(userProfile.must_change_password);

        // Configure Remember Me cookie duration (disallowed while temporary password pending)
        const isRemember = Boolean(rememberMe) && !mustChangePassword;
        if (isRemember) {
          // 30 days persistent cookie
          req.session.cookie.maxAge = 30 * 24 * 60 * 60 * 1000;
        } else {
          // Session cookie: terminates when browser closes
          req.session.cookie.expires = false;
          req.session.cookie.maxAge = null;
        }

        req.session.user = userProfile;
        const csrfToken = ensureCsrfToken(req);

        const profileService = require('../services/profileService');
        await profileService.recordLoginSessionMetadata(req, userProfile.id);

        // Save session explicitly before sending response
        req.session.save(async (saveErr) => {
          if (saveErr) {
            return next(saveErr);
          }

          await logAudit({
            actorId: userProfile.id,
            targetUserId: userProfile.id,
            action: mustChangePassword ? 'LOGIN_TEMP_PASSWORD_REQUIRED' : 'LOGIN_SUCCESS',
            details: { role: userProfile.role, mustChangePassword },
            req
          });

          return res.status(200).json({
            success: true,
            message: mustChangePassword
              ? 'Login berhasil. Anda wajib mengganti password sementara sebelum melanjutkan.'
              : 'Login successful',
            user: userProfile,
            mustChangePassword,
            csrfToken,
            redirect: mustChangePassword ? '/change-password.html' : '/dashboard.html'
          });
        });
      } catch (innerErr) {
        return next(innerErr);
      }
    });

  } catch (error) {
    next(error);
  }
}

/**
 * Check Current Active Session
 * GET /api/auth/me
 */
/**
 * Get Current Authenticated Session Info
 * Validates against live database so deactivated accounts are immediately logged out.
 * GET /api/auth/me
 */
async function getMe(req, res, next) {
  try {
    const sessionCookieName = process.env.SESSION_NAME || 'acm_sid';

    if (req.session && req.session.user && req.session.user.id) {
      const liveUser = await authService.findUserById(req.session.user.id);

      if (!liveUser || !Number(liveUser.is_active)) {
        return req.session.destroy(() => {
          res.clearCookie(sessionCookieName, {
            path: '/',
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax'
          });
          return res.status(200).json({
            success: true,
            authenticated: false,
            user: null
          });
        });
      }

      const normalizedUser = authService.formatSessionUser(liveUser);
      const hadCsrf = Boolean(req.session.csrfToken);
      req.session.user = normalizedUser;
      const csrfToken = ensureCsrfToken(req);

      const respondMe = () =>
        res.status(200).json({
          success: true,
          authenticated: true,
          user: normalizedUser,
          mustChangePassword: normalizedUser.must_change_password,
          csrfToken
        });

      if (!hadCsrf) {
        return req.session.save(() => respondMe());
      }
      return respondMe();
    }

    return res.status(200).json({
      success: true,
      authenticated: false,
      user: null
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Return current session CSRF token
 * GET /api/auth/csrf-token
 */
async function getCsrfToken(req, res, next) {
  try {
    const csrfToken = ensureCsrfToken(req);
    return req.session.save((err) => {
      if (err) return next(err);
      return res.status(200).json({
        success: true,
        csrfToken
      });
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Force-change temporary password on first login
 * POST /api/auth/change-temporary-password
 */
async function changeTemporaryPassword(req, res, next) {
  try {
    const sessionCookieName = process.env.SESSION_NAME || 'acm_sid';
    const currentPassword =
      typeof req.body.currentPassword === 'string'
        ? req.body.currentPassword
        : req.body.temporaryPassword;
    const { newPassword, confirmPassword } = req.body || {};

    if (
      typeof currentPassword !== 'string' ||
      currentPassword.length === 0 ||
      typeof newPassword !== 'string' ||
      newPassword.length === 0 ||
      typeof confirmPassword !== 'string' ||
      confirmPassword.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Password sementara, password baru, dan konfirmasi password baru wajib diisi.'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Konfirmasi password baru tidak cocok dengan password baru.'
      });
    }

    const user = await authService.findUserWithPasswordById(req.user.id);
    if (!user || !Number(user.is_active)) {
      return res.status(401).json({
        success: false,
        message: 'Akun Anda tidak aktif atau tidak ditemukan.'
      });
    }

    if (!Number(user.must_change_password)) {
      return res.status(400).json({
        success: false,
        message: 'Akun ini tidak dalam status wajib ganti password sementara.'
      });
    }

    const isTempValid = await authService.verifyPassword(currentPassword, user.password);
    if (!isTempValid) {
      await logAudit({
        actorId: user.id,
        targetUserId: user.id,
        action: 'TEMP_PASSWORD_CHANGE_FAILED',
        details: { reason: 'Invalid temporary password' },
        req
      });
      return res.status(400).json({
        success: false,
        message: 'Password sementara yang Anda masukkan salah.'
      });
    }

    const isSameAsTemp =
      newPassword === currentPassword ||
      (await authService.verifyPassword(newPassword, user.password));
    if (isSameAsTemp) {
      return res.status(400).json({
        success: false,
        message: 'Password baru tidak boleh sama dengan password sementara.'
      });
    }

    const policyResult = validatePasswordPolicy(newPassword, {
      username: user.username,
      name: user.name,
      email: user.email
    });

    if (!policyResult.valid) {
      return res.status(400).json({
        success: false,
        message: policyResult.message,
        errors: policyResult.errors
      });
    }

    const newHash = await authService.hashPassword(newPassword);
    await authService.completeTemporaryPasswordChange(user.id, newHash, req);

    const finalizeResponse = () => {
      res.clearCookie(sessionCookieName, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax'
      });

      return res.status(200).json({
        success: true,
        message: 'Password baru berhasil disimpan. Silakan login kembali menggunakan password baru Anda.',
        redirect: '/index.html?passwordChanged=1'
      });
    };

    if (req.session) {
      return req.session.destroy(() => finalizeResponse());
    }
    return finalizeResponse();
  } catch (error) {
    next(error);
  }
}

/**
 * Handle User Logout
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    const sessionCookieName = process.env.SESSION_NAME || 'acm_sid';
    const actorId = req.session && req.session.user ? req.session.user.id : null;

    if (actorId) {
      await logAudit({
        actorId,
        targetUserId: actorId,
        action: 'USER_LOGOUT',
        req
      });
    }

    if (req.session) {
      req.session.destroy((err) => {
        if (err) {
          return next(err);
        }

        res.clearCookie(sessionCookieName, {
          path: '/',
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax'
        });

        return res.status(200).json({
          success: true,
          message: 'Logout successful'
        });
      });
    } else {
      res.clearCookie(sessionCookieName, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax'
      });

      return res.status(200).json({
        success: true,
        message: 'Logout successful'
      });
    }
  } catch (error) {
    next(error);
  }
}

module.exports = {
  login,
  getMe,
  getCsrfToken,
  changeTemporaryPassword,
  logout
};
