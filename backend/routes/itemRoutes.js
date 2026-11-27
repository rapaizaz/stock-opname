/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - ITEM DATA MASTER ROUTES (PHASE 02.2)
 * Mounted at /api/items
 * =============================================================================
 */

const express = require('express');
const { z } = require('zod');
const router = express.Router();

const itemController = require('../controllers/itemController');
const { requireAuth, requireRole, requireCsrf } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/requestValidator');

const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID barang harus berupa angka positif.')
});

const openingBalanceSchema = z.object({
  warehouse_area_id: z.coerce.number().int().positive('Area lokasi wajib valid.'),
  quantity: z.coerce.number().nonnegative('Stok awal tidak boleh negatif.')
});

const createItemSchema = z.object({
  item_code: z.string().trim().min(2, 'Kode barang minimal 2 karakter.').max(50, 'Kode barang maksimal 50 karakter.'),
  barcode: z.string().trim().max(100).optional().nullable(),
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter.').max(150, 'Nama barang maksimal 150 karakter.'),
  category_id: z.coerce.number().int().positive('Kategori barang wajib dipilih.'),
  unit_id: z.coerce.number().int().positive('Satuan barang wajib dipilih.'),
  min_stock: z.coerce.number().nonnegative('Stok minimum tidak boleh negatif.').optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  warehouse_area_id: z.coerce.number().int().positive().optional().nullable(),
  initial_stock: z.coerce.number().nonnegative('Stok awal tidak boleh negatif.').optional().nullable(),
  opening_balances: z.array(openingBalanceSchema).optional()
});

const updateItemSchema = z.object({
  item_code: z.string().trim().min(2, 'Kode barang minimal 2 karakter.').max(50).optional(),
  barcode: z.string().trim().max(100).optional().nullable(),
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter.').max(150).optional(),
  category_id: z.coerce.number().int().positive().optional(),
  unit_id: z.coerce.number().int().positive().optional(),
  min_stock: z.coerce.number().nonnegative('Stok minimum tidak boleh negatif.').optional(),
  description: z.string().trim().max(1000).optional().nullable()
});

const locationBalanceSchema = z
  .object({
    warehouse_area_id: z.coerce.number().int().positive('Area lokasi wajib dipilih.'),
    quantity: z.coerce.number().nonnegative('Kuantitas tidak boleh negatif.').optional(),
    delta: z.coerce.number().optional(),
    expected_version: z.coerce.number().int().nonnegative().optional().nullable(),
    movement_type: z.enum(['opening_balance', 'manual_adjustment']).optional(),
    notes: z.string().trim().max(255).optional().nullable()
  })
  .refine((v) => v.quantity !== undefined || v.delta !== undefined, {
    message: 'Harap isi quantity target atau delta perubahan stok.'
  });

const rawExcelParser = express.raw({
  type: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream'
  ],
  limit: '2mb'
});

router.use(requireAuth);

router.get('/', itemController.index);

// Barcode & Excel Import routes MUST be mounted before '/:id'
router.get('/by-barcode', itemController.findByBarcode);
router.get('/by-barcode/:barcode', itemController.findByBarcode);

router.get('/import/template', requireRole(['admin']), itemController.downloadImportTemplate);
router.post(
  '/import/preview',
  requireRole(['admin']),
  requireCsrf,
  rawExcelParser,
  itemController.previewImport
);
router.post(
  '/import/commit',
  requireRole(['admin']),
  requireCsrf,
  rawExcelParser,
  itemController.commitImport
);

router.get('/:id', validateRequest({ params: idParamSchema }), itemController.show);
router.get('/:id/locations', validateRequest({ params: idParamSchema }), itemController.locations);

router.post(
  '/',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ body: createItemSchema }),
  itemController.create
);

router.patch(
  '/:id',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: updateItemSchema }),
  itemController.update
);

router.delete(
  '/:id',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  itemController.destroy
);

router.patch(
  '/:id/restore',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  itemController.restore
);

router.post(
  '/:id/restore',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema }),
  itemController.restore
);

router.post(
  '/:id/locations',
  requireRole(['admin']),
  requireCsrf,
  validateRequest({ params: idParamSchema, body: locationBalanceSchema }),
  itemController.upsertLocationBalance
);

module.exports = router;
