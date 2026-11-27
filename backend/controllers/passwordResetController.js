/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - PASSWORD RESET CONTROLLER (PHASE 02.7)
 * =============================================================================
 */

const passwordResetService = require('../services/passwordResetService');
const { handleControllerError } = require('../utils/controllerHelpers');

async function forgotPassword(req, res, next) {
  try {
    const result = await passwordResetService.requestPasswordResetOtp({
      email: req.body && req.body.email,
      action: 'forgot',
      req
    });
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function resendResetOtp(req, res, next) {
  try {
    const result = await passwordResetService.requestPasswordResetOtp({
      email: req.body && req.body.email,
      action: 'resend',
      req
    });
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function verifyResetOtp(req, res, next) {
  try {
    const result = await passwordResetService.verifyResetOtp({
      email: req.body && req.body.email,
      otp: req.body && req.body.otp,
      req
    });
    return res.status(200).json({
      success: true,
      message: 'Kode OTP berhasil diverifikasi. Silakan buat password baru Anda.',
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { resetToken, newPassword, confirmPassword } = req.body || {};
    const result = await passwordResetService.resetPasswordWithToken({
      resetToken,
      newPassword,
      confirmPassword,
      req
    });
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return handleControllerError(err, res, next);
  }
}

module.exports = {
  forgotPassword,
  resendResetOtp,
  verifyResetOtp,
  resetPassword
};

