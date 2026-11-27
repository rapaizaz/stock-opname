/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ACCOUNT PROFILE ROUTES
 * Endpoints for logged-in users (Admin, Operator, Pimpinan, User)
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const profileController = require('../controllers/profileController');
const { requireAuth, requireCsrf } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/requestValidator');

const profilePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Terlalu banyak percobaan ubah password. Silakan coba lagi setelah beberapa menit.'
  }
});

const profileMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Terlalu banyak permintaan perubahan profil. Silakan coba lagi beberapa saat lagi.'
  }
});

const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nama lengkap minimal 2 karakter.')
      .max(100, 'Nama lengkap maksimal 100 karakter.')
      .optional(),
    email: z
      .string()
      .trim()
      .email('Format alamat email tidak valid.')
      .max(100, 'Email maksimal 100 karakter.')
      .optional(),
    currentPassword: z.string().optional()
  })
  .passthrough();

const verifyEmailSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'Kode verifikasi harus tepat 6 digit angka.')
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.'),
  newPassword: z.string().min(1, 'Password baru wajib diisi.'),
  confirmPassword: z.string().min(1, 'Konfirmasi password baru wajib diisi.')
});

const activitiesQuerySchema = z.object({
  type: z.enum(['all', 'auth', 'profile', 'opname', 'items', 'warehouses', 'users']).optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal mulai harus YYYY-MM-DD.')
    .optional()
    .or(z.literal('')),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal akhir harus YYYY-MM-DD.')
    .optional()
    .or(z.literal('')),
  page: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional()
});

const sessionParamSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{16,64}$/, 'ID sesi tidak valid.')
});

const preferencesSchema = z.object({
  date_format: z.enum(['DD_MMM_YYYY', 'DD_MM_YYYY', 'YYYY_MM_DD']).optional(),
  rows_per_page: z.coerce
    .number()
    .int()
    .refine((val) => [10, 15, 20, 50].includes(val), {
      message: 'Jumlah baris tabel harus 10, 15, 20, atau 50.'
    })
    .optional(),
  in_app_notifications: z.boolean().optional()
});

// Route-scoped raw binary/multipart parser specifically for avatar upload (max ~2.1 MB wrapper)
const avatarRawParser = express.raw({
  type: (req) => {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    return ct.startsWith('image/') || ct.startsWith('multipart/form-data');
  },
  limit: '2200kb'
});

function handleAvatarParserError(err, _req, res, next) {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      code: 'FILE_TOO_LARGE',
      message: 'Ukuran foto profil maksimal 2 MB.'
    });
  }
  return next(err);
}

router.use(requireAuth);

router.get('/', profileController.getMyProfile);
router.patch(
  '/',
  profileMutationLimiter,
  requireCsrf,
  validateRequest({ body: updateProfileSchema }),
  profileController.updateMyProfile
);

router.post(
  '/verify-email',
  profileMutationLimiter,
  requireCsrf,
  validateRequest({ body: verifyEmailSchema }),
  profileController.verifyEmailChange
);
router.delete('/verify-email', requireCsrf, profileController.cancelEmailChange);

router.get('/avatar', profileController.getMyAvatar);
router.post(
  '/avatar',
  profileMutationLimiter,
  requireCsrf,
  avatarRawParser,
  handleAvatarParserError,
  profileController.uploadMyAvatar
);
router.delete('/avatar', profileMutationLimiter, requireCsrf, profileController.deleteMyAvatar);

router.post(
  '/change-password',
  profilePasswordLimiter,
  requireCsrf,
  validateRequest({ body: changePasswordSchema }),
  profileController.changeMyPassword
);

router.get('/sessions', profileController.listMySessions);
router.delete(
  '/sessions/:id',
  profileMutationLimiter,
  requireCsrf,
  validateRequest({ params: sessionParamSchema }),
  profileController.revokeMySession
);

router.get(
  '/activities',
  validateRequest({ query: activitiesQuerySchema }),
  profileController.listMyActivities
);

router.get('/preferences', profileController.getMyPreferences);
router.patch(
  '/preferences',
  profileMutationLimiter,
  requireCsrf,
  validateRequest({ body: preferencesSchema }),
  profileController.updateMyPreferences
);

module.exports = router;

