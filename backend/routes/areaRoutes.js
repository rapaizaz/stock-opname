/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - WAREHOUSE AREA ROUTES (PHASE 02.3)
 * Mounted at /api/areas
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const router = express.Router();

const warehouseController = require('../controllers/warehouseController');
const { requireAuth, requireRole, requireCsrf } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/requestValidator');

const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID area harus berupa angka positif.')
});

const updateAreaSchema = z.object({
  warehouse_id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]).optional(),
  code: z.string().trim().min(2, 'Kode area minimal 2 karakter.').max(50).optional(),
  name: z.string().trim().min(2, 'Nama area minimal 2 karakter.').max(120).optional(),
  description: z.string().trim().max(255).optional().nullable(),
  is_active: z.union([z.boolean(), z.number(), z.string()]).optional()
});

router.use(requireAuth);

router.patch(
  '/:id',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: updateAreaSchema }),
  warehouseController.updateArea
);

router.get('/:id/items', validateRequest({ params: idParamSchema }), warehouseController.getAreaItems);
router.get('/:id/stock', validateRequest({ params: idParamSchema }), warehouseController.getAreaStock);

module.exports = router;

