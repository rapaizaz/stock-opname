/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - WAREHOUSE ROUTES (PHASE 02.3)
 * Mounted at /api/warehouses
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const router = express.Router();

const warehouseController = require('../controllers/warehouseController');
const { requireAuth, requireRole, requireCsrf } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/requestValidator');

const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID gudang harus berupa angka positif.')
});

const createWarehouseSchema = z.object({
  code: z.string().trim().min(2, 'Kode gudang minimal 2 karakter.').max(50, 'Kode gudang maksimal 50 karakter.'),
  name: z.string().trim().min(2, 'Nama gudang minimal 2 karakter.').max(120, 'Nama gudang maksimal 120 karakter.'),
  location: z.string().trim().max(180).optional().nullable(),
  description: z.string().trim().max(255).optional().nullable(),
  is_active: z.union([z.boolean(), z.number(), z.string()]).optional()
});

const updateWarehouseSchema = createWarehouseSchema.partial();

const createAreaSchema = z.object({
  code: z.string().trim().min(2, 'Kode area minimal 2 karakter.').max(50, 'Kode area maksimal 50 karakter.'),
  name: z.string().trim().min(2, 'Nama area minimal 2 karakter.').max(120, 'Nama area maksimal 120 karakter.'),
  description: z.string().trim().max(255).optional().nullable(),
  is_active: z.union([z.boolean(), z.number(), z.string()]).optional()
});

router.use(requireAuth);

router.get('/summary', warehouseController.summary);
router.get('/', warehouseController.index);
router.post(
  '/',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ body: createWarehouseSchema }),
  warehouseController.create
);
router.get('/:id', validateRequest({ params: idParamSchema }), warehouseController.show);
router.patch(
  '/:id',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: updateWarehouseSchema }),
  warehouseController.update
);

router.get('/:id/areas', validateRequest({ params: idParamSchema }), warehouseController.listAreas);
router.post(
  '/:id/areas',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: createAreaSchema }),
  warehouseController.createArea
);
router.get('/:id/items', validateRequest({ params: idParamSchema }), warehouseController.listItems);
router.get('/:id/stock', validateRequest({ params: idParamSchema }), warehouseController.getWarehouseStock);

module.exports = router;

