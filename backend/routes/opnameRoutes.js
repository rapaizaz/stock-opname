/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - OPNAME APPROVAL FOUNDATION ROUTES (PHASE 02.8)
 * Mounted at /api/opname
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const router = express.Router();

const opnameApprovalController = require('../controllers/opnameApprovalController');
const { requireAuth, requireRole, requireCsrf } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/requestValidator');

const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID sesi opname harus berupa angka positif.')
});

const createDraftSchema = z.object({
  session_code: z.string().trim().min(3).max(50).optional(),
  title: z.string().trim().min(3, 'Judul sesi opname minimal 3 karakter.').max(150),
  period_label: z.string().trim().max(100).optional().nullable(),
  opname_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal opname wajib format YYYY-MM-DD.').optional(),
  warehouse_id: z.coerce.number().int().positive('Gudang wajib dipilih.'),
  warehouse_area_id: z.coerce.number().int().positive().optional().nullable(),
  area_ids: z.array(z.coerce.number().int().positive()).optional().nullable(),
  pic_operator_id: z.coerce.number().int().positive().optional().nullable(),
  team_member_ids: z.array(z.coerce.number().int().positive()).optional().nullable(),
  item_ids: z.array(z.coerce.number().int().positive()).optional(),
  notes: z.string().trim().max(1000).optional().nullable()
});

const recordCountsSchema = z.object({
  items: z
    .array(
      z.object({
        item_id: z.coerce.number().int().positive(),
        warehouse_area_id: z.coerce.number().int().positive(),
        physical_qty: z.coerce.number().nonnegative('Stok fisik tidak boleh negatif.'),
        expected_version: z.coerce.number().int().positive().optional().nullable(),
        notes: z.string().trim().max(255).optional().nullable()
      })
    )
    .min(1, 'Minimal 1 hasil penghitungan fisik harus dikirim.')
});

const approveBodySchema = z.object({
  notes: z.string().trim().max(500).optional().nullable()
});

const rejectBodySchema = z.object({
  reason: z.string().trim().min(3, 'Alasan penolakan wajib diisi minimal 3 karakter.').max(500)
});

router.use(requireAuth);

router.get('/operators', opnameApprovalController.listOperators);
router.get('/sessions', opnameApprovalController.index);
router.get('/sessions/:id', validateRequest({ params: idParamSchema }), opnameApprovalController.show);
router.get('/sessions/:id/approvals', validateRequest({ params: idParamSchema }), opnameApprovalController.approvals);
router.get('/sessions/:id/export', validateRequest({ params: idParamSchema }), opnameApprovalController.exportSession);

router.post(
  '/sessions',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ body: createDraftSchema }),
  opnameApprovalController.createDraft
);

router.post(
  '/sessions/:id/start',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  opnameApprovalController.start
);

router.post(
  '/sessions/:id/reopen',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  opnameApprovalController.reopen
);

router.post(
  '/sessions/:id/reconcile',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  opnameApprovalController.reconcile
);

router.post(
  '/sessions/:id/items',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: recordCountsSchema }),
  opnameApprovalController.recordCounts
);

router.post(
  '/sessions/:id/submit',
  requireRole(['operator']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  opnameApprovalController.submit
);

router.post(
  '/sessions/:id/approve',
  requireRole(['pimpinan']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: approveBodySchema }),
  opnameApprovalController.approve
);

router.post(
  '/sessions/:id/reject',
  requireRole(['pimpinan']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: rejectBodySchema }),
  opnameApprovalController.reject
);

module.exports = router;

