/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - AUTH ROUTES
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/authController');
const passwordResetController = require('../controllers/passwordResetController');
const { validateRequest } = require('../middleware/requestValidator');
const {
  requireAuthAllowTempPassword,
  requireCsrf
} = require('../middleware/authMiddleware');

// Dedicated Rate Limiter for failed Logins to prevent Brute-Force attacks
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes window
  max: 10, // Max 10 failed login attempts per IP per window
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan login gagal dari IP ini. Silakan coba lagi setelah 15 menit.'
  }
});

// Rate Limiter for temporary password changes
const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan ubah password. Silakan coba beberapa saat lagi.'
  }
});

// Dedicated Rate Limiter for OTP Password Recovery requests
const otpIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 35,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Terlalu banyak permintaan reset password dari IP ini. Silakan coba lagi setelah 15 menit.'
  }
});

const forgotOtpBodySchema = z.object({
  email: z.string().trim().email('Format alamat email tidak valid.')
});

const verifyOtpBodySchema = z.object({
  email: z.string().trim().email('Format alamat email tidak valid.'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Kode OTP wajib terdiri dari tepat 6 digit angka.')
});

const resetPasswordBodySchema = z.object({
  resetToken: z.string().trim().min(16, 'Token reset password tidak valid.'),
  newPassword: z.string().min(1, 'Password baru wajib diisi.'),
  confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi.')
});

// Authentication endpoints
router.post('/login', loginLimiter, authController.login);
router.get('/me', authController.getMe);
router.get('/csrf-token', requireAuthAllowTempPassword, authController.getCsrfToken);
router.post(
  '/change-temporary-password',
  passwordChangeLimiter,
  requireAuthAllowTempPassword,
  requireCsrf,
  authController.changeTemporaryPassword
);
router.post('/logout', authController.logout);

// Password Recovery OTP endpoints (BR-05)
router.post(
  '/forgot-password',
  otpIpLimiter,
  validateRequest({ body: forgotOtpBodySchema }),
  passwordResetController.forgotPassword
);
router.post(
  '/resend-reset-otp',
  otpIpLimiter,
  validateRequest({ body: forgotOtpBodySchema }),
  passwordResetController.resendResetOtp
);
router.post(
  '/verify-reset-otp',
  otpIpLimiter,
  validateRequest({ body: verifyOtpBodySchema }),
  passwordResetController.verifyResetOtp
);
router.post(
  '/reset-password',
  otpIpLimiter,
  validateRequest({ body: resetPasswordBodySchema }),
  passwordResetController.resetPassword
);

module.exports = router;

