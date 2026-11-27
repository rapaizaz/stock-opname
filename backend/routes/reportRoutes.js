/**
 * =============================================================================
 * PT ADITYA CREATIVES MANUFACTURING - REPORT ROUTES (PHASE 03)
 * Mounted at /api/reports
 * =============================================================================
 */

const express = require('express');
const router = express.Router();

const reportController = require('../controllers/reportController');
const { requireAuth } = require('../middleware/authMiddleware');

router.use(requireAuth);

router.get('/opname', reportController.index);
router.get('/opname/export', reportController.exportExcel);

module.exports = router;
