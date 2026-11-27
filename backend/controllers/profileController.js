/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ACCOUNT PROFILE CONTROLLER
 * Handles REST endpoints for Profil Saya (account, password, avatar, sessions,
 * activities, and preferences). Identity always comes strictly from req.user.id.
 * =============================================================================
 */

const fs = require('fs');
const profileService = require('../services/profileService');
const { handleControllerError } = require('../utils/controllerHelpers');

const RESTRICTED_PROFILE_FIELDS = [
  'role',
  'is_active',
  'isActive',
  'area_gudang',
  'areaGudang',
  'username',
  'must_change_password',
  'mustChangePassword',
  'id',
  'user_id',
  'userId'
];

async function getMyProfile(req, res, next) {
  try {
    const profile = await profileService.getProfile(
      req.user.id,
      req.session ? req.session.meta : null
    );
    return res.status(200).json({
      success: true,
      ...profile
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function updateMyProfile(req, res, next) {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const attemptedRestricted = RESTRICTED_PROFILE_FIELDS.filter((field) =>
      Object.prototype.hasOwnProperty.call(body, field)
    );

    if (attemptedRestricted.length > 0) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_FIELD_UPDATE',
        message:
          'Perubahan role, status akun, username, ID, atau penugasan gudang tidak diizinkan melalui halaman profil.'
      });
    }

    const result = await profileService.updateOwnProfile(req.user.id, body, req);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function verifyEmailChange(req, res, next) {
  try {
    const result = await profileService.verifyEmailChangeOtp(
      req.user.id,
      req.body && req.body.otp,
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Alamat email login Anda berhasil diverifikasi dan diperbarui.',
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function cancelEmailChange(req, res, next) {
  try {
    const result = await profileService.cancelPendingEmailChange(req.user.id);
    return res.status(200).json({
      success: true,
      message: 'Permintaan perubahan email dibatalkan.',
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getMyAvatar(req, res, next) {
  try {
    const { filePath, mime } = await profileService.getAvatarFile(req.user.id);
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'private, no-cache');
    return fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function uploadMyAvatar(req, res, next) {
  try {
    const result = await profileService.uploadAvatar(
      req.user.id,
      req.body,
      req.headers['content-type'],
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Foto profil berhasil diperbarui.',
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function deleteMyAvatar(req, res, next) {
  try {
    const result = await profileService.removeAvatar(req.user.id, req);
    return res.status(200).json({
      success: true,
      message: 'Foto profil berhasil dihapus.',
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function changeMyPassword(req, res, next) {
  try {
    const sessionCookieName = process.env.SESSION_NAME || 'acm_sid';
    await profileService.changeOwnPassword(req.user.id, req.body || {}, req);

    const finalizeResponse = () => {
      res.clearCookie(sessionCookieName, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax'
      });

      return res.status(200).json({
        success: true,
        requiresRelogin: true,
        message: 'Password berhasil diperbarui. Silakan login kembali menggunakan password baru Anda.',
        redirect: '/index.html?passwordChanged=1'
      });
    };

    if (req.session) {
      return req.session.destroy(() => finalizeResponse());
    }
    return finalizeResponse();
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function listMySessions(req, res, next) {
  try {
    const sessions = await profileService.listActiveSessions(req.user.id, req.sessionID);
    return res.status(200).json({
      success: true,
      sessions
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function revokeMySession(req, res, next) {
  try {
    const sessions = await profileService.revokeSession(
      req.user.id,
      req.params.id,
      req.sessionID,
      req
    );
    return res.status(200).json({
      success: true,
      message: 'Sesi perangkat berhasil diakhiri.',
      sessions
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function listMyActivities(req, res, next) {
  try {
    const data = await profileService.listOwnActivities(req.user.id, req.query || {});
    return res.status(200).json({
      success: true,
      ...data
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function getMyPreferences(req, res, next) {
  try {
    const preferences = await profileService.getUserPreferences(req.user.id);
    return res.status(200).json({
      success: true,
      preferences
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function updateMyPreferences(req, res, next) {
  try {
    const preferences = await profileService.updatePreferences(req.user.id, req.body || {}, req);
    return res.status(200).json({
      success: true,
      message: 'Preferensi berhasil disimpan.',
      preferences
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  verifyEmailChange,
  cancelEmailChange,
  getMyAvatar,
  uploadMyAvatar,
  deleteMyAvatar,
  changeMyPassword,
  listMySessions,
  revokeMySession,
  listMyActivities,
  getMyPreferences,
  updateMyPreferences
};

